"""AI 代理：把浏览器请求转发到本地 Ollama 或任意 OpenAI 兼容接口。

浏览器直连 Ollama 常被 CORS（OLLAMA_ORIGINS）拦住，外部接口也会暴露 Key 与跨域限制，
因此统一由本地 FastAPI 转发。上游流式响应在此归一化为 SSE：

    data: {"delta": "..."}
    data: {"done": true}
    data: {"error": "..."}
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Iterator
from urllib.parse import urlparse

from fastapi import APIRouter
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/ai", tags=["ai"])

TIMEOUT = 600


class ChatMessage(BaseModel):
    role: str = Field(default="user")
    content: str = ""


class ChatRequest(BaseModel):
    provider: str = "ollama"
    baseUrl: str = "http://127.0.0.1:11434"
    apiKey: str = ""
    model: str = ""
    messages: list[ChatMessage] = Field(default_factory=list)
    temperature: float = 0.7


class ModelsRequest(BaseModel):
    provider: str = "ollama"
    baseUrl: str = "http://127.0.0.1:11434"
    apiKey: str = ""


def _sse(payload: dict) -> str:
    return "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"


def _check_base(base_url: str) -> str:
    base = (base_url or "").strip().rstrip("/")
    parsed = urlparse(base)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("接口地址必须以 http:// 或 https:// 开头，例如 http://127.0.0.1:11434")
    return base


def _openai_endpoint(base: str, suffix: str) -> str:
    """兼容 base 写法：/v1、直接给 /chat/completions、或只给域名。"""
    lowered = base.lower()
    if lowered.endswith("/chat/completions"):
        root = base[: -len("/chat/completions")]
    elif lowered.endswith("/v1"):
        root = base[: -len("/v1")]
    else:
        root = base
    return root + "/v1/" + suffix


def _friendly_error(url: str, exc: Exception) -> str:
    host = urlparse(url).netloc
    if isinstance(exc, urllib.error.HTTPError):
        try:
            body = exc.read().decode("utf-8", "replace").strip()
        except Exception:  # noqa: BLE001 - 读取失败时只保留状态码
            body = ""
        detail = f"：{body[:600]}" if body else ""
        return f"上游接口返回 HTTP {exc.code}{detail}"
    if isinstance(exc, urllib.error.URLError):
        reason = getattr(exc, "reason", exc)
        return f"无法连接 {host}（{reason}）。请确认服务已启动、地址与端口正确。"
    if isinstance(exc, TimeoutError):
        return f"连接 {host} 超时，模型可能仍在生成，请稍后重试。"
    return f"{type(exc).__name__}：{exc}"


def _request(url: str, payload: dict | None, api_key: str = "", method: str = "POST") -> urllib.request.Request:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json", "Accept": "text/event-stream, application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    return urllib.request.Request(url, data=data, headers=headers, method=method)


def _iter_ollama(url: str, payload: dict) -> Iterator[str]:
    req = _request(url, payload)
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        content_type = (resp.headers.get("Content-Type") or "").lower()
        # Ollama 流式返回 application/x-ndjson（或未标注类型）；只有明确的单个 JSON 才走整体解析
        is_stream = "ndjson" in content_type or "event-stream" in content_type
        if "json" in content_type and not is_stream:
            obj = json.loads(resp.read().decode("utf-8", "replace"))
            text = (obj.get("message") or {}).get("content") or obj.get("response") or ""
            if text:
                yield _sse({"delta": text})
            yield _sse({"done": True})
            return

        for raw in resp:
            line = raw.decode("utf-8", "replace").strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            if obj.get("error"):
                yield _sse({"error": str(obj["error"])})
                return
            text = (obj.get("message") or {}).get("content") or ""
            if text:
                yield _sse({"delta": text})
            if obj.get("done"):
                break
    yield _sse({"done": True})


def _iter_openai(url: str, payload: dict, api_key: str) -> Iterator[str]:
    req = _request(url, payload, api_key)
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        content_type = (resp.headers.get("Content-Type") or "").lower()
        if "json" in content_type and "event-stream" not in content_type:
            obj = json.loads(resp.read().decode("utf-8", "replace"))
            choices = obj.get("choices") or []
            text = ""
            if choices:
                text = (choices[0].get("message") or {}).get("content") or ""
            if text:
                yield _sse({"delta": text})
            yield _sse({"done": True})
            return

        for raw in resp:
            line = raw.decode("utf-8", "replace").strip()
            if not line or not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if not data or data == "[DONE]":
                break
            try:
                obj = json.loads(data)
            except json.JSONDecodeError:
                continue
            if obj.get("error"):
                message = obj["error"]
                if isinstance(message, dict):
                    message = message.get("message") or json.dumps(message, ensure_ascii=False)
                yield _sse({"error": str(message)})
                return
            choices = obj.get("choices") or []
            if not choices:
                continue
            delta = choices[0].get("delta") or {}
            text = delta.get("content")
            if isinstance(text, list):  # 少数网关把 content 拆成片段
                text = "".join(part.get("text", "") for part in text if isinstance(part, dict))
            if text:
                yield _sse({"delta": text})
    yield _sse({"done": True})


def _stream_chat(body: ChatRequest) -> Iterator[str]:
    base = _check_base(body.baseUrl)
    model = (body.model or "").strip()
    if not model:
        yield _sse({"error": "未配置模型名称，请在「AI 设置」中选择或填写模型。"})
        return
    messages = [{"role": m.role or "user", "content": m.content or ""} for m in body.messages]
    if not messages:
        yield _sse({"error": "消息为空。"})
        return

    if body.provider == "openai":
        url = _openai_endpoint(base, "chat/completions")
        payload = {
            "model": model,
            "messages": messages,
            "temperature": body.temperature,
            "stream": True,
        }
        iterator = lambda: _iter_openai(url, payload, body.apiKey)  # noqa: E731
    else:
        url = base + "/api/chat"
        payload = {
            "model": model,
            "messages": messages,
            "stream": True,
            "options": {"temperature": body.temperature},
        }
        iterator = lambda: _iter_ollama(url, payload)  # noqa: E731

    try:
        yield from iterator()
    except Exception as exc:  # noqa: BLE001 - 统一转成可读错误发给前端
        yield _sse({"error": _friendly_error(url, exc)})


@router.post("/chat")
def chat(body: ChatRequest) -> StreamingResponse:
    return StreamingResponse(
        _stream_chat(body),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.post("/models")
def models(body: ModelsRequest) -> JSONResponse:
    try:
        base = _check_base(body.baseUrl)
        if body.provider == "openai":
            url = _openai_endpoint(base, "models")
            req = _request(url, None, body.apiKey, method="GET")
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            names = [item.get("id") for item in (data.get("data") or []) if item.get("id")]
        else:
            url = base + "/api/tags"
            req = _request(url, None, method="GET")
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8", "replace"))
            names = [item.get("name") for item in (data.get("models") or []) if item.get("name")]
        return JSONResponse(
            {"models": sorted(names, key=str.lower)},
            headers={"Cache-Control": "no-store"},
        )
    except Exception as exc:  # noqa: BLE001
        return JSONResponse(
            {"error": _friendly_error(url if "url" in locals() else body.baseUrl, exc), "models": []},
            status_code=502,
            headers={"Cache-Control": "no-store"},
        )

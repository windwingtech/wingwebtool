(() => {
for(const root of document.querySelectorAll('[data-svgedit-page]')){
 if(root.dataset.ready)continue;root.dataset.ready='1';
 const frame=root.querySelector('[data-editor-frame]'),button=root.querySelector('[data-editor-fullscreen]'),status=root.querySelector('[data-host-status]');
 button.onclick=async()=>{try{if(!frame.requestFullscreen)throw Error('当前浏览器不支持此全屏功能。');await frame.requestFullscreen();status.textContent='';}catch(e){status.textContent=e.message;}};
}
})();

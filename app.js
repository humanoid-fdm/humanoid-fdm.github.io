const tabs=[...document.querySelectorAll('[role="tab"]')];
function activateTab(tab){tabs.forEach(t=>{const selected=t===tab;t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;document.getElementById(t.getAttribute('aria-controls')).hidden=!selected;if(!selected)document.getElementById(t.getAttribute('aria-controls')).querySelectorAll('video').forEach(v=>v.pause())})}
tabs.forEach((tab,index)=>{tab.addEventListener('click',()=>activateTab(tab));tab.addEventListener('keydown',event=>{let target;if(event.key==='ArrowRight')target=tabs[(index+1)%tabs.length];if(event.key==='ArrowLeft')target=tabs[(index-1+tabs.length)%tabs.length];if(event.key==='Home')target=tabs[0];if(event.key==='End')target=tabs[tabs.length-1];if(target){event.preventDefault();activateTab(target);target.focus()}})});
const dialog=document.getElementById('figure-dialog'),figure=document.getElementById('figure-image'),caption=document.getElementById('figure-caption');
document.querySelectorAll('[data-figure]').forEach(button=>button.addEventListener('click',()=>{figure.src=button.dataset.figure;figure.alt=button.querySelector('img').alt;caption.textContent=button.dataset.caption;dialog.showModal()}));
document.getElementById('close-figure').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target===dialog){const box=dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)dialog.close()}});

const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const heroVideo=document.getElementById('hero-video'),heroToggle=document.getElementById('hero-toggle');
let heroPausedByUser=false;
function updateHeroControl(){heroToggle.textContent=heroVideo.paused?'Play highlights':'Pause highlights';heroToggle.setAttribute('aria-label',heroToggle.textContent)}
heroToggle.addEventListener('click',()=>{heroPausedByUser=!heroVideo.paused;if(heroVideo.paused)heroVideo.play().catch(updateHeroControl);else heroVideo.pause()});
heroVideo.addEventListener('play',updateHeroControl);heroVideo.addEventListener('pause',updateHeroControl);
new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting&&!reducedMotion.matches&&!heroPausedByUser)heroVideo.play().catch(updateHeroControl);else heroVideo.pause()}},{threshold:.25}).observe(heroVideo);
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)heroVideo.pause()});

const scenes={
 'narrow-maze':{name:'Narrow maze',duration:30,version:7,light:4,copy:'A narrow passage through the maze.'},
 'obstacle-course':{name:'Obstacle course',duration:17,version:7,light:4,copy:'Navigating between obstacle pillars.'},
 'stair-course':{name:'Stair course',duration:20,version:7,light:6,copy:'Traversing the outdoor stair course.'},
 'rough-terrain':{name:'Rough terrain',duration:64,version:7,light:4,copy:'Walking and turning on uneven, leaf-covered ground.'},
 'forest-longterm':{name:'Forest longterm',duration:193,version:7,light:4,copy:'An extended forest traverse.'},
 'indoor-corridor':{name:'Indoor corridor',duration:71.366667,version:7,light:4,copy:'Walking along an indoor corridor.'},
 ramp:{name:'Ramp',duration:86,version:7,light:6,copy:'Navigation along the outdoor ramp.'}
};
const pairs={
 'forest-longterm':{name:'Forest longterm',duration:193,version:8},
 'rough-terrain':{name:'Rough terrain',duration:64,version:7},
 'indoor-corridor':{name:'Indoor corridor',duration:71.366667,version:8},
 ramp:{name:'Ramp',duration:88,version:8}
};
function timeLabel(t){const s=Math.max(0,Math.floor(t));return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`}

// The files are streamed: the browser fetches the part it plays (byte ranges), also after a jump. One clock drives each pair.
// On a slow connection (three stops within 15 s, or a wait of 4 s) the light copies with the same times play for the rest of the visit.
let slowConnection=false;
class RecordingPlayer{
 constructor(prefix,videoId,errorId){
  this.prefix=prefix;this.video=document.getElementById(videoId);this.button=document.getElementById(prefix+'-play');this.range=document.getElementById(prefix+'-time');this.clock=document.getElementById(prefix+'-clock');this.speed=document.getElementById(prefix+'-speed');this.status=document.getElementById(prefix+'-status');this.error=document.getElementById(errorId);this.generation=0;this.ready=false;this.scrubbing=false;this.resumeAfterSeek=false;this.wantsPlay=false;this.startedLoad=false;this.speed.value='2';
  this.video.defaultPlaybackRate=this.video.playbackRate=2;
  this.button.addEventListener('click',()=>{if(this.wantsPlay||!this.video.paused)this.pause();else this.play()});
  document.getElementById(prefix+'-restart').addEventListener('click',()=>{const resume=!this.video.paused;this.video.currentTime=0;this.update();if(resume)this.play()});
  this.range.addEventListener('pointerdown',()=>this.beginScrub());
  this.range.addEventListener('input',()=>{this.beginScrub();this.clock.textContent=`${timeLabel(Number(this.range.value))} / ${timeLabel(Math.round(this.duration))}`});
  this.range.addEventListener('change',()=>this.commitSeek());
  this.range.addEventListener('pointercancel',()=>this.commitSeek());
  this.range.addEventListener('pointerup',()=>setTimeout(()=>{if(this.scrubbing)this.commitSeek()},0));
  this.range.addEventListener('blur',()=>{if(this.scrubbing)this.commitSeek()});
  this.speed.addEventListener('change',()=>{this.video.defaultPlaybackRate=this.video.playbackRate=Number(this.speed.value);this.updateSpeed()});
  this.video.addEventListener('loadedmetadata',()=>{this.duration=this.video.duration;this.range.max=String(this.duration);this.video.playbackRate=Number(this.speed.value);this.update()});
  this.video.addEventListener('timeupdate',()=>{if(!this.scrubbing)this.update()});
  this.video.addEventListener('play',()=>{this.wantsPlay=true;this.button.textContent='Pause';this.status.textContent=''});
  this.video.addEventListener('pause',()=>{if(!this.scrubbing&&!this.wantsPlay)this.button.textContent='Play'});
  this.video.addEventListener('ended',()=>{this.wantsPlay=false;this.button.textContent='Play';this.update()});
  this.video.addEventListener('error',()=>{if(this.startedLoad){this.error.hidden=false;this.ready=false;this.button.disabled=this.range.disabled=true;this.status.textContent='Select this recording again to retry.'}});
  this.video.addEventListener('seeked',()=>{if(!this.scrubbing)this.update()});
  let notice,limit,flowing=false,stops=[];
  this.video.addEventListener('waiting',()=>{
   clearTimeout(notice);clearTimeout(limit);notice=setTimeout(()=>{if(this.wantsPlay)this.status.textContent='Buffering…'},400);limit=setTimeout(()=>this.lighten(),4000);
   if(flowing&&!this.video.seeking){const now=performance.now();stops=[...stops.filter(t=>now-t<15000),now];if(stops.length>2)this.lighten()}
   flowing=false;
  });
  for(const event of ['playing','pause','emptied'])this.video.addEventListener(event,()=>{clearTimeout(notice);clearTimeout(limit);flowing=event==='playing';if(event==='emptied')stops=[];if(this.status.textContent==='Buffering…')this.status.textContent=''});
 }
 updateSpeed(){
  if(this.prefix==='sync')document.getElementById('sync-speed-label').textContent=this.speed.value+'×';
  else document.getElementById('demo-duration').textContent=timeLabel(Math.round(this.duration))+' · '+this.speed.value+'×';
 }
 update(){if(this.scrubbing)return;this.range.value=String(this.video.currentTime);this.clock.textContent=`${timeLabel(this.video.currentTime)} / ${timeLabel(Math.round(this.duration||0))}`}
 pause(){this.wantsPlay=false;this.video.pause();this.button.textContent=this.ready?'Play':'Loading…'}
 async play(){
  if(!this.ready)return;
  if(slowConnection&&this.heavy){this.wantsPlay=true;return this.lighten()}
  if(this.video.ended||this.video.currentTime>=this.duration-.025)this.video.currentTime=0;
  this.wantsPlay=true;heroVideo.pause();(this===syncPlayer?galleryPlayer:syncPlayer).pause();const generation=this.generation;
  try{await this.video.play();if(generation!==this.generation||!this.wantsPlay)this.video.pause()}catch(error){if(error.name!=='AbortError'&&generation===this.generation){this.wantsPlay=false;this.button.textContent='Play';this.status.textContent='Press Play to start.'}}
 }
 beginScrub(){if(!this.ready||this.scrubbing)return;this.resumeAfterSeek=this.wantsPlay||!this.video.paused;this.scrubbing=true;this.video.pause()}
 commitSeek(){
  if(!this.ready)return;
  const resume=this.scrubbing?this.resumeAfterSeek:(this.wantsPlay||!this.video.paused);
  const target=Math.max(0,Math.min(Number(this.range.value),this.duration));
  this.scrubbing=false;this.wantsPlay=false;this.video.currentTime=target;this.update();
  if(resume&&target<this.duration-.025)this.play();else this.button.textContent='Play';
 }
 prepare(url,poster,duration,light){
  this.generation++;this.pause();this.video.removeAttribute('src');this.video.querySelectorAll('source').forEach(s=>s.remove());this.video.load();this.video.poster=poster;
  this.asset=url;this.light=light;this.duration=duration;this.ready=false;this.startedLoad=false;this.scrubbing=false;this.range.value='0';this.range.max=String(duration);this.button.disabled=this.range.disabled=true;this.button.textContent='Loading…';this.error.hidden=true;this.status.textContent='';this.clock.textContent=`00:00 / ${timeLabel(Math.round(duration))}`;this.speed.value='2';this.updateSpeed();
 }
 get heavy(){return Boolean(this.light)&&!this.video.currentSrc.endsWith(this.light)}
 // The present picture stays in view until the light copy has its first one.
 lighten(){
  if(!this.heavy||!this.wantsPlay)return;
  const video=this.video,from=video.currentTime;
  if(video.readyState>1){const still=document.createElement('canvas');still.width=1280;still.height=Math.round(1280*video.videoHeight/video.videoWidth);still.getContext('2d').drawImage(video,0,0,still.width,still.height);video.poster=still.toDataURL('image/jpeg',.9)}
  slowConnection=true;this.generation++;this.ready=this.startedLoad=false;this.load(true,from);
 }
 async load(autoplay=false,from=0){
  const generation=this.generation;
  if(this.startedLoad){if(autoplay)this.wantsPlay=true;if(this.ready&&autoplay)this.play();return}
  this.startedLoad=true;this.wantsPlay=autoplay;this.status.textContent='Loading recording…';
  try{
   const ready=new Promise((resolve,reject)=>{this.video.addEventListener('loadedmetadata',resolve,{once:true});this.video.addEventListener('error',reject,{once:true})});
   this.video.preload='auto';this.video.src=slowConnection&&this.light||this.asset;this.video.load();await ready;
   if(generation!==this.generation)return;
   if(from){this.video.currentTime=from;this.update()}
   this.ready=true;this.button.disabled=this.range.disabled=false;this.button.textContent='Play';this.status.textContent='';this.updateSpeed();
   if(this.wantsPlay)this.play();
  }catch(error){if(generation===this.generation){this.startedLoad=false;this.wantsPlay=false;this.status.textContent='Could not load the recording. Select it again to retry.';this.error.hidden=false}}
 }
}
const galleryPlayer=new RecordingPlayer('demo','demo-video','video-error');
const syncPlayer=new RecordingPlayer('sync','sync-video','sync-error');
function selectScene(id,autoplay=true){
 const scene=scenes[id],file=`assets/${id}-v${scene.version}`;galleryPlayer.prepare(`${file}.mp4`,`${file}-poster.jpg`,scene.duration,`assets/${id}-v${scene.light}.mp4`);
 document.getElementById('demo-name').textContent=scene.name;document.getElementById('demo-label').textContent=scene.name.toUpperCase();document.getElementById('demo-copy').textContent=scene.copy;galleryPlayer.video.setAttribute('aria-label',scene.name);
 document.querySelectorAll('[data-scene]').forEach(b=>{const selected=b.dataset.scene===id;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected))});
 if(autoplay){syncPlayer.pause();galleryPlayer.load(true)}
}
function selectPair(id,load=true){
 const pair=pairs[id],file=`assets/paired-${id}-v${pair.version}`;syncPlayer.prepare(`${file}.mp4`,`${file}-poster.jpg`,pair.duration,`assets/paired-${id}-v5.mp4`);
 document.getElementById('sync-name').textContent=pair.name;document.querySelectorAll('[data-sync]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sync===id)));
 if(load){galleryPlayer.pause();syncPlayer.load(false)}
}
document.querySelectorAll('[data-scene]').forEach(button=>button.addEventListener('click',()=>selectScene(button.dataset.scene)));
document.querySelectorAll('[data-sync]').forEach(button=>button.addEventListener('click',()=>selectPair(button.dataset.sync)));
selectScene('narrow-maze',false);selectPair('forest-longterm',false);
const preparePlayers=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){(entry.target.id==='replay'?syncPlayer:galleryPlayer).load(false);preparePlayers.unobserve(entry.target)}},{rootMargin:'1000px'});
preparePlayers.observe(document.getElementById('replay'));preparePlayers.observe(document.getElementById('demos'));

// Muted experiment loops start together when their tab and cards are visible.
const experimentVideos=[...document.querySelectorAll('.experiment-films video')];
function refreshExperiments(){experimentVideos.forEach(video=>{const r=video.getBoundingClientRect(),visible=!document.getElementById('panel-real').hidden&&r.bottom>0&&r.top<innerHeight&&!document.hidden;video.defaultPlaybackRate=video.playbackRate=2;if(visible){video.preload='auto';video.play().catch(()=>{})}else video.pause()})}
const experimentObserver=new IntersectionObserver(refreshExperiments,{threshold:.1});experimentVideos.forEach(video=>experimentObserver.observe(video));
tabs.forEach(tab=>tab.addEventListener('click',()=>requestAnimationFrame(refreshExperiments)));
tabs.forEach(tab=>tab.addEventListener('keydown',()=>requestAnimationFrame(refreshExperiments)));
document.addEventListener('visibilitychange',()=>{if(document.hidden){heroVideo.pause();galleryPlayer.pause();syncPlayer.pause()}refreshExperiments()});
const copyBib=document.getElementById('copy-bibtex');
copyBib.addEventListener('click',async()=>{const text=document.getElementById('bibtex-code').textContent;try{await navigator.clipboard.writeText(text);copyBib.textContent='Copied';document.getElementById('copy-status').textContent='BibTeX copied to clipboard.'}catch{const range=document.createRange();range.selectNodeContents(document.getElementById('bibtex-code'));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);copyBib.textContent='Select and copy';document.getElementById('copy-status').textContent='Citation selected. Use your copy shortcut.'}});

// Simulation grid: muted clip pairs start together and loop while the Simulation tab and the grid are visible; a click enlarges a clip.
const simGrid=document.querySelector('.sim-grid'),simVideos=[...document.querySelectorAll('.sim-cell video')],figureVideo=document.getElementById('figure-video');
let simStarted=false;
function refreshSimulation(){if(!simGrid)return;const r=simGrid.getBoundingClientRect(),visible=!document.getElementById('panel-sim').hidden&&r.bottom>0&&r.top<innerHeight&&!document.hidden&&!dialog.open&&!reducedMotion.matches;simVideos.forEach(video=>{if(visible){video.preload='auto';if(!simStarted)video.currentTime=0;video.play().catch(()=>{})}else video.pause()});if(visible)simStarted=true}
if(simGrid){new IntersectionObserver(refreshSimulation,{threshold:.05}).observe(simGrid);tabs.forEach(tab=>{tab.addEventListener('click',()=>requestAnimationFrame(refreshSimulation));tab.addEventListener('keydown',()=>requestAnimationFrame(refreshSimulation))});document.addEventListener('visibilitychange',refreshSimulation)}
document.querySelectorAll('.sim-cell').forEach(cell=>cell.addEventListener('click',()=>{figure.hidden=true;figure.removeAttribute('src');figureVideo.hidden=false;figureVideo.poster=cell.querySelector('video').poster;figureVideo.src=cell.dataset.video;caption.textContent=cell.dataset.caption;dialog.showModal();refreshSimulation();figureVideo.play().catch(()=>{})}));
dialog.addEventListener('close',()=>{if(figureVideo&&!figureVideo.hidden){figureVideo.pause();figureVideo.removeAttribute('src');figureVideo.load();figureVideo.hidden=true;figure.hidden=false}refreshSimulation()});

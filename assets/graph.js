var js=Object.create;var jr=Object.defineProperty;var Xs=Object.getOwnPropertyDescriptor;var Ys=Object.getOwnPropertyNames;var Ks=Object.getPrototypeOf,Zs=Object.prototype.hasOwnProperty;var Xr=(a,n)=>()=>{try{return n||a((n={exports:{}}).exports,n),n.exports}catch(t){throw n=0,t}};var Qs=(a,n,t,e)=>{if(n&&typeof n=="object"||typeof n=="function")for(let r of Ys(n))!Zs.call(a,r)&&r!==t&&jr(a,r,{get:()=>n[r],enumerable:!(e=Xs(n,r))||e.enumerable});return a};var Ht=(a,n,t)=>(t=a!=null?js(Ks(a)):{},Qs(n||!a||!a.__esModule?jr(t,"default",{value:a,enumerable:!0}):t,a));var yn=Xr((Kh,Ba)=>{"use strict";var $t=typeof Reflect=="object"?Reflect:null,Jr=$t&&typeof $t.apply=="function"?$t.apply:function(n,t,e){return Function.prototype.apply.call(n,t,e)},On;$t&&typeof $t.ownKeys=="function"?On=$t.ownKeys:Object.getOwnPropertySymbols?On=function(n){return Object.getOwnPropertyNames(n).concat(Object.getOwnPropertySymbols(n))}:On=function(n){return Object.getOwnPropertyNames(n)};function rl(a){console&&console.warn&&console.warn(a)}var ti=Number.isNaN||function(n){return n!==n};function Ae(){Ae.init.call(this)}Ba.exports=Ae;Ba.exports.once=ll;Ae.EventEmitter=Ae;Ae.prototype._events=void 0;Ae.prototype._eventsCount=0;Ae.prototype._maxListeners=void 0;var ei=10;function Un(a){if(typeof a!="function")throw new TypeError('The "listener" argument must be of type Function. Received type '+typeof a)}Object.defineProperty(Ae,"defaultMaxListeners",{enumerable:!0,get:function(){return ei},set:function(a){if(typeof a!="number"||a<0||ti(a))throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received '+a+".");ei=a}});Ae.init=function(){(this._events===void 0||this._events===Object.getPrototypeOf(this)._events)&&(this._events=Object.create(null),this._eventsCount=0),this._maxListeners=this._maxListeners||void 0};Ae.prototype.setMaxListeners=function(n){if(typeof n!="number"||n<0||ti(n))throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received '+n+".");return this._maxListeners=n,this};function ni(a){return a._maxListeners===void 0?Ae.defaultMaxListeners:a._maxListeners}Ae.prototype.getMaxListeners=function(){return ni(this)};Ae.prototype.emit=function(n){for(var t=[],e=1;e<arguments.length;e++)t.push(arguments[e]);var r=n==="error",i=this._events;if(i!==void 0)r=r&&i.error===void 0;else if(!r)return!1;if(r){var o;if(t.length>0&&(o=t[0]),o instanceof Error)throw o;var s=new Error("Unhandled error."+(o?" ("+o.message+")":""));throw s.context=o,s}var l=i[n];if(l===void 0)return!1;if(typeof l=="function")Jr(l,this,t);else for(var d=l.length,u=si(l,d),e=0;e<d;++e)Jr(u[e],this,t);return!0};function ai(a,n,t,e){var r,i,o;if(Un(t),i=a._events,i===void 0?(i=a._events=Object.create(null),a._eventsCount=0):(i.newListener!==void 0&&(a.emit("newListener",n,t.listener?t.listener:t),i=a._events),o=i[n]),o===void 0)o=i[n]=t,++a._eventsCount;else if(typeof o=="function"?o=i[n]=e?[t,o]:[o,t]:e?o.unshift(t):o.push(t),r=ni(a),r>0&&o.length>r&&!o.warned){o.warned=!0;var s=new Error("Possible EventEmitter memory leak detected. "+o.length+" "+String(n)+" listeners added. Use emitter.setMaxListeners() to increase limit");s.name="MaxListenersExceededWarning",s.emitter=a,s.type=n,s.count=o.length,rl(s)}return a}Ae.prototype.addListener=function(n,t){return ai(this,n,t,!1)};Ae.prototype.on=Ae.prototype.addListener;Ae.prototype.prependListener=function(n,t){return ai(this,n,t,!0)};function il(){if(!this.fired)return this.target.removeListener(this.type,this.wrapFn),this.fired=!0,arguments.length===0?this.listener.call(this.target):this.listener.apply(this.target,arguments)}function ri(a,n,t){var e={fired:!1,wrapFn:void 0,target:a,type:n,listener:t},r=il.bind(e);return r.listener=t,e.wrapFn=r,r}Ae.prototype.once=function(n,t){return Un(t),this.on(n,ri(this,n,t)),this};Ae.prototype.prependOnceListener=function(n,t){return Un(t),this.prependListener(n,ri(this,n,t)),this};Ae.prototype.removeListener=function(n,t){var e,r,i,o,s;if(Un(t),r=this._events,r===void 0)return this;if(e=r[n],e===void 0)return this;if(e===t||e.listener===t)--this._eventsCount===0?this._events=Object.create(null):(delete r[n],r.removeListener&&this.emit("removeListener",n,e.listener||t));else if(typeof e!="function"){for(i=-1,o=e.length-1;o>=0;o--)if(e[o]===t||e[o].listener===t){s=e[o].listener,i=o;break}if(i<0)return this;i===0?e.shift():ol(e,i),e.length===1&&(r[n]=e[0]),r.removeListener!==void 0&&this.emit("removeListener",n,s||t)}return this};Ae.prototype.off=Ae.prototype.removeListener;Ae.prototype.removeAllListeners=function(n){var t,e,r;if(e=this._events,e===void 0)return this;if(e.removeListener===void 0)return arguments.length===0?(this._events=Object.create(null),this._eventsCount=0):e[n]!==void 0&&(--this._eventsCount===0?this._events=Object.create(null):delete e[n]),this;if(arguments.length===0){var i=Object.keys(e),o;for(r=0;r<i.length;++r)o=i[r],o!=="removeListener"&&this.removeAllListeners(o);return this.removeAllListeners("removeListener"),this._events=Object.create(null),this._eventsCount=0,this}if(t=e[n],typeof t=="function")this.removeListener(n,t);else if(t!==void 0)for(r=t.length-1;r>=0;r--)this.removeListener(n,t[r]);return this};function ii(a,n,t){var e=a._events;if(e===void 0)return[];var r=e[n];return r===void 0?[]:typeof r=="function"?t?[r.listener||r]:[r]:t?sl(r):si(r,r.length)}Ae.prototype.listeners=function(n){return ii(this,n,!0)};Ae.prototype.rawListeners=function(n){return ii(this,n,!1)};Ae.listenerCount=function(a,n){return typeof a.listenerCount=="function"?a.listenerCount(n):oi.call(a,n)};Ae.prototype.listenerCount=oi;function oi(a){var n=this._events;if(n!==void 0){var t=n[a];if(typeof t=="function")return 1;if(t!==void 0)return t.length}return 0}Ae.prototype.eventNames=function(){return this._eventsCount>0?On(this._events):[]};function si(a,n){for(var t=new Array(n),e=0;e<n;++e)t[e]=a[e];return t}function ol(a,n){for(;n+1<a.length;n++)a[n]=a[n+1];a.pop()}function sl(a){for(var n=new Array(a.length),t=0;t<n.length;++t)n[t]=a[t].listener||a[t];return n}function ll(a,n){return new Promise(function(t,e){function r(o){a.removeListener(n,i),e(o)}function i(){typeof a.removeListener=="function"&&a.removeListener("error",r),t([].slice.call(arguments))}li(a,n,i,{once:!0}),n!=="error"&&dl(a,r,{once:!0})})}function dl(a,n,t){typeof a.on=="function"&&li(a,"error",n,t)}function li(a,n,t,e){if(typeof a.on=="function")e.once?a.once(n,t):a.on(n,t);else if(typeof a.addEventListener=="function")a.addEventListener(n,function r(i){e.once&&a.removeEventListener(n,r),t(i)});else throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type '+typeof a)}});var lr=Xr((cf,ho)=>{ho.exports=function(n){return n!==null&&typeof n=="object"&&typeof n.addUndirectedEdgeWithKey=="function"&&typeof n.dropNode=="function"&&typeof n.multi=="boolean"}});function Js(a,n,t,e){if(!/^\d+$/.test(String(a??"")))return e;let r=Number(a);return Number.isInteger(r)&&r>=n&&r<=t?r:e}function el(){return window.matchMedia("(max-width: 760px)").matches}function Na(a){let n=new URLSearchParams;return n.set("scope",a.scope),a.focus&&(n.set("focus",a.focus),n.set("depth",String(Math.min(3,Math.max(1,a.depth||1))))),a.scope==="documents"&&a.folder&&n.set("folder",a.folder),a.type&&n.set("type",a.type),a.q&&n.set("q",a.q),a.large&&n.set("large","1"),n.toString()}function Ma(a,n=null){let e=["scope","focus","depth","folder","type","q","status","maxNodes","maxEdges","limit","offset","large"].some(f=>a.has(f)),r=a.get("scope")==="knowledge"?"knowledge":"documents",i=r==="knowledge"?"item:":"doc:",o=a.get("focus")||null;o&&!o.startsWith(i)&&(o=o.startsWith("doc:")||o.startsWith("item:")||o.startsWith("source:")?null:`${i}${o}`),!e&&n&&r==="documents"&&(o=`doc:${n}`);let s=a.get("depth"),l=o?Js(s??"1",1,3,1):0,d=r==="documents"&&a.get("folder")||null,u=a.get("type")||null,c=a.get("q")||"";return{scope:r,focus:o,depth:l,folder:d,type:u,q:c,large:a.get("large")==="1"||a.get("large")==="true"}}function tl(a){let n=new URLSearchParams;return n.set("scope",a.scope),a.focus&&(n.set("focus",a.focus),n.set("depth",String(Math.min(3,Math.max(1,a.depth||1))))),a.scope==="documents"&&a.folder&&n.set("folder",a.folder),a.type&&n.set("type",a.type),a.q&&n.set("q",a.q),a.large?n.set("large","1"):el()&&(n.set("maxNodes","200"),n.set("maxEdges","600")),`/api/graph?${n.toString()}`}async function Yr(a,n,t){let e=await a(tl(n),{signal:t});if(!e||typeof e!="object"||!Array.isArray(e.nodes)||!Array.isArray(e.edges))throw new Error("图谱响应格式无效");return e}function nl(a,n,t){return Math.min(t,Math.max(n,a))}function Kr(a){let n=null,t=0,e=0,r=0,i=null,o="idle",s={progress:0,batches:0,batchDurationMs:0,totalIterations:0,engine:"forceatlas2",barnesHut:!0};function l(){r&&(cancelAnimationFrame(r),r=0),i=null}function d(f,h=!1){if(n){try{n.postMessage({type:"cancel",jobId:f})}catch{}n.terminate(),n=null}h||l()}function u(f){o=f,a.onState?.(f)}function c(){if(r=0,!i)return;let f=i;i=null,a.onPositions(f.ids,f.positions,f.meta)}return{getState(){return{state:o,meta:{...s}}},start(f){if(this.cancel(),typeof Worker>"u")return u("unavailable"),a.onUnavailable?.(),!1;t+=1,e=t,s={progress:0,batches:0,batchDurationMs:0,totalIterations:f.maxIterationsHint||0,engine:"forceatlas2",barnesHut:!0},u("running");try{n=new Worker("/assets/graph-worker.js")}catch{return u("unavailable"),a.onUnavailable?.(),!1}let h=n;h.onmessage=v=>{if(e!==t||n!==h)return;let g=v.data;if(!(!g||typeof g!="object"||g.jobId!==t)){if(g.type==="layout-error"){d(t),u("failed"),a.onError?.(new Error(g.message||"layout_failed"));return}if(g.type==="positions"||g.type==="done"){let m=new Float32Array(g.positions);if(s.progress=g.totalIterations>0?nl(g.iteration/g.totalIterations,0,1):1,s.batches+=1,s.batchDurationMs=g.batchDurationMs||0,s.totalIterations=g.totalIterations||s.totalIterations,i={ids:f.ids,positions:m,meta:{...s,done:g.type==="done",iteration:g.iteration}},r||(r=requestAnimationFrame(c)),a.onProgress?.({...s,done:g.type==="done"}),g.type==="done"){let p=i;d(t,!0),e=0,r&&(cancelAnimationFrame(r),r=0),i=p,i&&c(),u("done"),a.onDone?.({...s})}}}},h.onerror=()=>{n===h&&(d(t),u("failed"),a.onError?.(new Error("layout_worker_error")))};try{let v=f.nodes,g=f.edges,m=f.positions?new Float32Array(f.positions):null;h.postMessage({type:"start",job:{jobId:t,nodes:v,edges:g,initialPositions:m?m.buffer:null,maxIterationsHint:f.maxIterationsHint||0}},m?[m.buffer]:[])}catch{return d(t),u("failed"),a.onError?.(new Error("layout_worker_post_failed")),!1}return!0},cancel(){e&&(d(e),e=0),l(),o==="running"&&u("cancelled")},dispose(){d(e||t),e=0,u("idle")}}}var Vh=Object.freeze({minRatio:.18,maxRatio:8});var al={note:"#4f756b",manual:"#a26a2c",reference:"#3f6b92",meeting:"#7d5a8a",fact:"#8b2d4b",relation:"#205f56",source:"#8a7757",edge:"#b8ad9c",edgeStrong:"#7a5d45",edgeEvidence:"#9aa58f",label:"#242c28",labelSoft:"#5f6a64",muted:"#9aa39d",surface:"#fbf8f1",surfaceStrong:"#fffdf8",backdrop:"#fbf8f1e6",selection:"#8b2d4b"};function Ga(){let a=getComputedStyle(document.documentElement),n={...al};for(let t of Object.keys(n)){let e=a.getPropertyValue(`--graph-${t}`).trim();e&&(n[t]=e)}return n}function Wn(a){return a.kind==="document"?a.docType||"note":a.kind}function Dt(a,n){return n[Wn(a)]||n.note}function vn(a,n){return a.kind==="evidence"?n.edgeEvidence:a.kind==="relation"?n.relation:n.edge}var mn={note:"笔记",manual:"手册",reference:"参考",meeting:"会议",fact:"事实",relation:"关系",source:"来源"},za={wiki:"Wiki 链接",markdown:"Markdown 链接",relative:"相对链接",relation:"显式关系",evidence:"来源证据"};var Rt=Object.freeze({x:.5,y:.5,ratio:1}),Ct=.18,kt=8;function je(a,n,t){return Math.min(t,Math.max(n,a))}function Zr(a,n){let t=a.kind==="source"?4.3:5,e=Math.min(5.5,Math.sqrt(Math.max(0,a.degree||0))*(n?1.15:1.55));return t+e}function Qr(a){let{container:n,nodes:t,edges:e,positions:r,palette:i,callbacks:o}=a,s=document.createElement("canvas");s.className="graph-canvas-element",s.tabIndex=0,s.setAttribute("role","img"),s.setAttribute("aria-label",`Canvas 图谱，${t.length} 个节点，${e.length} 条关系`),n.replaceChildren(s);let l=s.getContext("2d");if(!l)throw new Error("canvas_unavailable");let d=r,u=i,c=null,f=null,h=!1,v=0,g={...Rt},m=0,p=null,y=null,x=0,S=1,_=1,T=1,C=new Map(t.map(F=>[F.id,F])),D=new Map,P=new Map,k=new Map(e.map(F=>[F.id,F]));for(let F of e){for(let[ne,Z]of[[F.source,F.target],[F.target,F.source]]){if(ne===Z)continue;let K=D.get(ne)??new Set;K.add(Z),D.set(ne,K)}P.set(F.id,{source:F.source,target:F.target})}let I=[...t].sort((F,ne)=>(F.degree||0)-(ne.degree||0)||F.id.localeCompare(ne.id)),L=[...t].sort((F,ne)=>(ne.degree||0)-(F.degree||0)),G=t.length>1e3,A=new Map;function R(){return Math.min(S,_)*.8}function z(F,ne){let Z=R()/g.ratio;return{x:(F-g.x)*Z+S/2,y:(ne-g.y)*Z+_/2}}function B(F,ne){let Z=s.getBoundingClientRect(),K=F-Z.left,ge=ne-Z.top;for(let de=I.length-1;de>=0;de-=1){let ce=I[de],ve=d.get(ce.id)??{x:.5,y:.5},xe=z(ve.x,ve.y),Ce=Zr(ce,G)+5,ke=xe.x-K,Me=xe.y-ge;if(ke*ke+Me*Me<=Ce*Ce)return ce.id}return null}function M(F,ne){return!!F&&(F===ne||D.get(F)?.has(ne))}function W(F,ne,Z,K){let ge=F.node.label;l.font='12px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';let ce=l.measureText(ge).width+8,ve=18,xe=F.point.x+F.radius+4;xe+ce>S-4&&(xe=F.point.x-F.radius-4-ce),xe<4&&(xe=je(F.point.x-ce/2,4,Math.max(4,S-ce-4)));let Ce=je(F.point.y,ve/2+4,Math.max(ve/2+4,_-ve/2-4)),ke={x:xe,y:Ce-ve/2,width:ce,height:ve};for(let Me of K)if(ke.x<Me.x+Me.width&&ke.x+ke.width>Me.x&&ke.y<Me.y+Me.height&&ke.y+ke.height>Me.y)return!1;return K.push(ke),l.fillStyle=Z,l.beginPath(),l.roundRect(ke.x,ke.y,ke.width,ke.height,5),l.fill(),l.fillStyle=ne,l.textBaseline="middle",l.fillText(ge,xe+4,Ce),!0}function H(){if(v=0,h)return;let F=s.getBoundingClientRect();S=Math.max(1,Math.round(F.width)),_=Math.max(1,Math.round(F.height)),T=Math.min(2,window.devicePixelRatio||1);let ne=Math.round(S*T),Z=Math.round(_*T);(s.width!==ne||s.height!==Z)&&(s.width=ne,s.height=Z),l.setTransform(T,0,0,T,0,0),l.clearRect(0,0,S,_);let K=c||f,ge=g.ratio>1.7&&e.length>150&&!K;if(l.lineCap="round",!ge){for(let me of e){let we=P.get(me.id);if(!we)continue;let Le=K?we.source===K||we.target===K:!1;if(K&&!Le)continue;let Ve=d.get(we.source),ut=d.get(we.target);if(!Ve||!ut)continue;let it=z(Ve.x,Ve.y),ot=z(ut.x,ut.y);l.beginPath(),l.moveTo(it.x,it.y),l.lineTo(ot.x,ot.y),l.strokeStyle=Le?u.edgeStrong:vn(me,u),l.globalAlpha=me.kind==="evidence"?.5:.72,l.lineWidth=Le?1.6:me.kind==="evidence"?.75:1,l.setLineDash(me.kind==="evidence"?[3,3]:[]),l.stroke()}l.setLineDash([]),l.globalAlpha=1}let de=[];for(let me of I){let we=d.get(me.id)??{x:.5,y:.5},Le=z(we.x,we.y),Ve=24;if(Le.x<-Ve||Le.y<-Ve||Le.x>S+Ve||Le.y>_+Ve)continue;let ut=M(c,me.id),it=M(f,me.id),ot=Zr(me,G);c&&!ut&&(ot*=.8),me.id===c&&(ot+=1.5),me.id===f&&(ot+=2);let Ut=!!c&&!ut;l.globalAlpha=Ut?.22:1,l.beginPath(),l.arc(Le.x,Le.y,ot,0,Math.PI*2),l.fillStyle=Ut?u.muted:Dt(me,u),l.fill(),me.id===f?(l.globalAlpha=1,l.lineWidth=2.2,l.strokeStyle=u.selection,l.stroke()):me.id===c&&(l.globalAlpha=1,l.lineWidth=1.5,l.strokeStyle=u.label,l.stroke()),de.push({node:me,point:Le,radius:ot,highlighted:ut,selectedOrNeighbor:it})}l.globalAlpha=1;let ce=[];x=0;let ve=window.matchMedia("(max-width: 760px)").matches,xe=g.ratio<=(ve?.62:.82)||!ve&&t.length<=34,Ce=g.ratio<=.55,ke=me=>{x>=90||W(me,u.label,u.backdrop,ce)&&(x+=1)},Me=de.filter(me=>me.highlighted||me.selectedOrNeighbor);Me.sort((me,we)=>+(we.node.id===f)-+(me.node.id===f));for(let me of Me)ke(me);if(xe){let me=new Map(de.map(we=>[we.node.id,we]));for(let we of L){if(x>=80)break;if(Me.some(Ve=>Ve.node.id===we.id))continue;let Le=me.get(we.id);Le&&(Le.node.kind!=="source"||Ce)&&ke(Le)}}s.setAttribute("aria-label",`Canvas 图谱，${t.length} 个节点，${e.length} 条关系`)}function Y(){!v&&!h&&(v=requestAnimationFrame(H))}function ee(){o.onCamera?.({...g})}function he(F){g={x:je(Number.isFinite(F.x)?F.x:Rt.x,-.5,1.5),y:je(Number.isFinite(F.y)?F.y:Rt.y,-.5,1.5),ratio:je(Number(F.ratio)||Rt.ratio,Ct,kt)},ee(),Y()}function J(F,ne=210){if(m&&cancelAnimationFrame(m),window.matchMedia("(prefers-reduced-motion: reduce)").matches||ne<=0){he({...g,...F});return}let K={...g},ge=performance.now(),de=ce=>{let ve=je((ce-ge)/ne,0,1),xe=1-Math.pow(1-ve,3);g={x:K.x+((F.x??K.x)-K.x)*xe,y:K.y+((F.y??K.y)-K.y)*xe,ratio:K.ratio+((F.ratio??K.ratio)-K.ratio)*xe},ee(),Y(),ve<1?m=requestAnimationFrame(de):m=0};m=requestAnimationFrame(de)}function ue(F,ne,Z){m&&(cancelAnimationFrame(m),m=0);let K=R(),ge=je(g.ratio/F,Ct,kt),de=(ne-S/2)*g.ratio/K+g.x,ce=(Z-_/2)*g.ratio/K+g.y;he({x:de-(ne-S/2)*ge/K,y:ce-(Z-_/2)*ge/K,ratio:ge})}function Re(F,ne){let Z=B(F,ne);Z!==c&&(c=Z,o.onHover?.(Z),Y())}function le(){let F=[...A.values()];if(F.length<2)return null;let[ne,Z]=F,K=s.getBoundingClientRect(),ge=ne.x-K.left,de=ne.y-K.top,ce=Z.x-K.left,ve=Z.y-K.top;return{distance:Math.max(1,Math.hypot(ce-ge,ve-de)),centerX:(ge+ce)/2,centerY:(de+ve)/2}}function Ne(F,ne){let Z=s.getBoundingClientRect(),K=B(F.x,F.y);p={mode:"pan",pointerId:F.id,pointerType:ne,startCamera:{...g},startX:F.x,startY:F.y,moved:!1,downNode:K,rectLeft:Z.left,rectTop:Z.top}}function b(F){if(F.pointerType==="mouse"&&F.button!==0)return;F.preventDefault();try{s.setPointerCapture(F.pointerId)}catch{}m&&(cancelAnimationFrame(m),m=0);let ne={id:F.pointerId,x:F.clientX,y:F.clientY};if(A.set(F.pointerId,ne),A.size===2){let Z=le();p={mode:"pinch",startCamera:{...g},startDistance:Z.distance,startCenterX:Z.centerX,startCenterY:Z.centerY}}else A.size===1&&Ne(ne,F.pointerType)}function We(F){let ne=A.get(F.pointerId);if(!ne){F.pointerType==="mouse"&&Re(F.clientX,F.clientY);return}if(ne.x=F.clientX,ne.y=F.clientY,A.size>=2&&p?.mode==="pinch"){let Z=le(),K=R(),ge=Z.distance/p.startDistance,de=p.startCamera,ce=je(de.ratio/ge,Ct,kt),ve=(p.startCenterX-S/2)*de.ratio/K+de.x,xe=(p.startCenterY-_/2)*de.ratio/K+de.y;he({x:ve-(Z.centerX-S/2)*ce/K,y:xe-(Z.centerY-_/2)*ce/K,ratio:ce});return}if(p?.mode==="pan"&&p.pointerId===F.pointerId){let Z=F.clientX-p.startX,K=F.clientY-p.startY;if(!p.moved&&Math.hypot(Z,K)>4&&(p.moved=!0,c=null,o.onHover?.(null)),p.moved){let ge=R(),de=Z*p.startCamera.ratio/ge,ce=K*p.startCamera.ratio/ge;he({x:p.startCamera.x-de,y:p.startCamera.y-ce,ratio:p.startCamera.ratio})}}}function Oe(F,ne=!1){let Z=A.get(F.pointerId);if(A.delete(F.pointerId),p?.mode==="pan"&&p.pointerId===F.pointerId){let K=p;if(p=null,c=null,!ne&&!K.moved){let ge=K.downNode;if(ge){let de=performance.now();o.onSelect?.(ge),y?.nodeId===ge&&de-y.time<340?(y=null,o.onFocus?.(ge)):y={nodeId:ge,time:de}}else o.onSelect?.(null);Y()}}if(A.size===1&&p?.mode==="pinch"){let K=[...A.values()][0];Ne(K,(K.id===F.pointerId,"touch"))}else A.size===0&&(p=null)}function N(F){Oe(F,!1);try{s.releasePointerCapture(F.pointerId)}catch{}}function ae(F){Oe(F,!0)}function fe(F){F.pointerType==="mouse"&&A.size===0&&(c=null,o.onHover?.(null),Y())}function pe(F){F.preventDefault();let ne=s.getBoundingClientRect(),Z=F.deltaMode===1?F.deltaY*18:F.deltaY,K=je(Math.exp(-Z*.0014),.6,1.6);ue(K,F.clientX-ne.left,F.clientY-ne.top)}function oe(F){if(F.key==="+"||F.key==="=")F.preventDefault(),J({ratio:je(g.ratio/1.25,Ct,kt)},150);else if(F.key==="-"||F.key==="_")F.preventDefault(),J({ratio:je(g.ratio/.8,Ct,kt)},150);else if(F.key==="0"||F.key==="Home")F.preventDefault(),J({...Rt});else if(F.key.startsWith("Arrow")){F.preventDefault();let ne=R(),Z=40*g.ratio/ne,K=F.key==="ArrowLeft"?-Z:F.key==="ArrowRight"?Z:0,ge=F.key==="ArrowUp"?-Z:F.key==="ArrowDown"?Z:0;J({x:g.x+K,y:g.y+ge},120)}else F.key==="Escape"&&o.onSelect?.(null)}return s.addEventListener("pointerdown",b),s.addEventListener("pointermove",We),s.addEventListener("pointerup",N),s.addEventListener("pointercancel",ae),s.addEventListener("pointerleave",fe),s.addEventListener("wheel",pe,{passive:!1}),s.addEventListener("keydown",oe),s.addEventListener("contextmenu",F=>F.preventDefault()),requestAnimationFrame(()=>{h||(Y(),o.onReady?.())}),{mode:"canvas",getCameraState(){return{...g,angle:0}},setCameraState(F){he(F)},zoomBy(F){J({ratio:je(g.ratio/F,Ct,kt)},160)},fit(){J({...Rt})},reset(){J({...Rt})},focusNode(F){let ne=d.get(F);ne&&J({x:ne.x,y:ne.y,ratio:je(Math.min(g.ratio,.86),Ct,kt)},220)},setSelected(F){f=F||null,Y()},setHovered(F){c=F||null,Y()},updatePositions(F){d=F,Y()},applyTheme(F){u=F,Y()},resize(){Y()},getDisplayedLabelCount(){return x},dispose(){h||(h=!0,v&&cancelAnimationFrame(v),m&&cancelAnimationFrame(m),s.removeEventListener("pointerdown",b),s.removeEventListener("pointermove",We),s.removeEventListener("pointerup",N),s.removeEventListener("pointercancel",ae),s.removeEventListener("pointerleave",fe),s.removeEventListener("wheel",pe),s.removeEventListener("keydown",oe),s.remove(),d=new Map)}}}var hi=Ht(yn(),1);function ul(){let a=arguments[0];for(let n=1,t=arguments.length;n<t;n++)if(arguments[n])for(let e in arguments[n])a[e]=arguments[n][e];return a}var ze=ul;typeof Object.assign=="function"&&(ze=Object.assign);function Qe(a,n,t,e){let r=a._nodes.get(n),i=null;return r&&(e==="mixed"?i=r.out&&r.out[t]||r.undirected&&r.undirected[t]:e==="directed"?i=r.out&&r.out[t]:i=r.undirected&&r.undirected[t]),i}function Ue(a){return typeof a=="object"&&a!==null}function fi(a){let n;for(n in a)return!1;return!0}function Ze(a,n,t){Object.defineProperty(a,n,{enumerable:!1,configurable:!1,writable:!0,value:t})}function at(a,n,t){let e={enumerable:!0,configurable:!0};typeof t=="function"?e.get=t:(e.value=t,e.writable=!1),Object.defineProperty(a,n,e)}function di(a){return!(!Ue(a)||a.attributes&&!Array.isArray(a.attributes))}function cl(){let a=Math.floor(Math.random()*256)&255;return()=>a++}function ht(){let a=arguments,n=null,t=-1;return{[Symbol.iterator](){return this},next(){let e=null;do{if(n===null){if(t++,t>=a.length)return{done:!0};n=a[t][Symbol.iterator]()}if(e=n.next(),e.done){n=null;continue}break}while(!0);return e}}}function qt(){return{[Symbol.iterator](){return this},next(){return{done:!0}}}}var _n=class extends Error{constructor(n){super(),this.name="GraphError",this.message=n}},te=class a extends _n{constructor(n){super(n),this.name="InvalidArgumentsGraphError",typeof Error.captureStackTrace=="function"&&Error.captureStackTrace(this,a.prototype.constructor)}},X=class a extends _n{constructor(n){super(n),this.name="NotFoundGraphError",typeof Error.captureStackTrace=="function"&&Error.captureStackTrace(this,a.prototype.constructor)}},se=class a extends _n{constructor(n){super(n),this.name="UsageGraphError",typeof Error.captureStackTrace=="function"&&Error.captureStackTrace(this,a.prototype.constructor)}};function gi(a,n){this.key=a,this.attributes=n,this.clear()}gi.prototype.clear=function(){this.inDegree=0,this.outDegree=0,this.undirectedDegree=0,this.undirectedLoops=0,this.directedLoops=0,this.in={},this.out={},this.undirected={}};function pi(a,n){this.key=a,this.attributes=n,this.clear()}pi.prototype.clear=function(){this.inDegree=0,this.outDegree=0,this.directedLoops=0,this.in={},this.out={}};function vi(a,n){this.key=a,this.attributes=n,this.clear()}vi.prototype.clear=function(){this.undirectedDegree=0,this.undirectedLoops=0,this.undirected={}};function jt(a,n,t,e,r){this.key=n,this.attributes=r,this.undirected=a,this.source=t,this.target=e}jt.prototype.attach=function(){let a="out",n="in";this.undirected&&(a=n="undirected");let t=this.source.key,e=this.target.key;this.source[a][e]=this,!(this.undirected&&t===e)&&(this.target[n][t]=this)};jt.prototype.attachMulti=function(){let a="out",n="in",t=this.source.key,e=this.target.key;this.undirected&&(a=n="undirected");let r=this.source[a],i=r[e];if(typeof i>"u"){r[e]=this,this.undirected&&t===e||(this.target[n][t]=this);return}i.previous=this,this.next=i,r[e]=this,this.target[n][t]=this};jt.prototype.detach=function(){let a=this.source.key,n=this.target.key,t="out",e="in";this.undirected&&(t=e="undirected"),delete this.source[t][n],delete this.target[e][a]};jt.prototype.detachMulti=function(){let a=this.source.key,n=this.target.key,t="out",e="in";this.undirected&&(t=e="undirected"),this.previous===void 0?this.next===void 0?(delete this.source[t][n],delete this.target[e][a]):(this.next.previous=void 0,this.source[t][n]=this.next,this.target[e][a]=this.next):(this.previous.next=this.next,this.next!==void 0&&(this.next.previous=this.previous))};var mi=0,yi=1,hl=2,bi=3;function ft(a,n,t,e,r,i,o){let s,l,d,u;if(e=""+e,t===mi){if(s=a._nodes.get(e),!s)throw new X(`Graph.${n}: could not find the "${e}" node in the graph.`);d=r,u=i}else if(t===bi){if(r=""+r,l=a._edges.get(r),!l)throw new X(`Graph.${n}: could not find the "${r}" edge in the graph.`);let c=l.source.key,f=l.target.key;if(e===c)s=l.target;else if(e===f)s=l.source;else throw new X(`Graph.${n}: the "${e}" node is not attached to the "${r}" edge (${c}, ${f}).`);d=i,u=o}else{if(l=a._edges.get(e),!l)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`);t===yi?s=l.source:s=l.target,d=r,u=i}return[s,d,u]}function fl(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);return o.attributes[s]}}function gl(a,n,t){a.prototype[n]=function(e,r){let[i]=ft(this,n,t,e,r);return i.attributes}}function pl(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);return o.attributes.hasOwnProperty(s)}}function vl(a,n,t){a.prototype[n]=function(e,r,i,o){let[s,l,d]=ft(this,n,t,e,r,i,o);return s.attributes[l]=d,this.emit("nodeAttributesUpdated",{key:s.key,type:"set",attributes:s.attributes,name:l}),this}}function ml(a,n,t){a.prototype[n]=function(e,r,i,o){let[s,l,d]=ft(this,n,t,e,r,i,o);if(typeof d!="function")throw new te(`Graph.${n}: updater should be a function.`);let u=s.attributes,c=d(u[l]);return u[l]=c,this.emit("nodeAttributesUpdated",{key:s.key,type:"set",attributes:s.attributes,name:l}),this}}function yl(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);return delete o.attributes[s],this.emit("nodeAttributesUpdated",{key:o.key,type:"remove",attributes:o.attributes,name:s}),this}}function bl(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);if(!Ue(s))throw new te(`Graph.${n}: provided attributes are not a plain object.`);return o.attributes=s,this.emit("nodeAttributesUpdated",{key:o.key,type:"replace",attributes:o.attributes}),this}}function xl(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);if(!Ue(s))throw new te(`Graph.${n}: provided attributes are not a plain object.`);return ze(o.attributes,s),this.emit("nodeAttributesUpdated",{key:o.key,type:"merge",attributes:o.attributes,data:s}),this}}function _l(a,n,t){a.prototype[n]=function(e,r,i){let[o,s]=ft(this,n,t,e,r,i);if(typeof s!="function")throw new te(`Graph.${n}: provided updater is not a function.`);return o.attributes=s(o.attributes),this.emit("nodeAttributesUpdated",{key:o.key,type:"update",attributes:o.attributes}),this}}var Tl=[{name:a=>`get${a}Attribute`,attacher:fl},{name:a=>`get${a}Attributes`,attacher:gl},{name:a=>`has${a}Attribute`,attacher:pl},{name:a=>`set${a}Attribute`,attacher:vl},{name:a=>`update${a}Attribute`,attacher:ml},{name:a=>`remove${a}Attribute`,attacher:yl},{name:a=>`replace${a}Attributes`,attacher:bl},{name:a=>`merge${a}Attributes`,attacher:xl},{name:a=>`update${a}Attributes`,attacher:_l}];function Sl(a){Tl.forEach(function({name:n,attacher:t}){t(a,n("Node"),mi),t(a,n("Source"),yi),t(a,n("Target"),hl),t(a,n("Opposite"),bi)})}function El(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}return i.attributes[r]}}function wl(a,n,t){a.prototype[n]=function(e){let r;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>1){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let i=""+e,o=""+arguments[1];if(r=Qe(this,i,o,t),!r)throw new X(`Graph.${n}: could not find an edge for the given path ("${i}" - "${o}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,r=this._edges.get(e),!r)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}return r.attributes}}function Al(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}return i.attributes.hasOwnProperty(r)}}function Dl(a,n,t){a.prototype[n]=function(e,r,i){let o;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>3){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let s=""+e,l=""+r;if(r=arguments[2],i=arguments[3],o=Qe(this,s,l,t),!o)throw new X(`Graph.${n}: could not find an edge for the given path ("${s}" - "${l}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,o=this._edges.get(e),!o)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}return o.attributes[r]=i,this.emit("edgeAttributesUpdated",{key:o.key,type:"set",attributes:o.attributes,name:r}),this}}function Rl(a,n,t){a.prototype[n]=function(e,r,i){let o;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>3){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let s=""+e,l=""+r;if(r=arguments[2],i=arguments[3],o=Qe(this,s,l,t),!o)throw new X(`Graph.${n}: could not find an edge for the given path ("${s}" - "${l}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,o=this._edges.get(e),!o)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}if(typeof i!="function")throw new te(`Graph.${n}: updater should be a function.`);return o.attributes[r]=i(o.attributes[r]),this.emit("edgeAttributesUpdated",{key:o.key,type:"set",attributes:o.attributes,name:r}),this}}function Cl(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}return delete i.attributes[r],this.emit("edgeAttributesUpdated",{key:i.key,type:"remove",attributes:i.attributes,name:r}),this}}function kl(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}if(!Ue(r))throw new te(`Graph.${n}: provided attributes are not a plain object.`);return i.attributes=r,this.emit("edgeAttributesUpdated",{key:i.key,type:"replace",attributes:i.attributes}),this}}function Ll(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}if(!Ue(r))throw new te(`Graph.${n}: provided attributes are not a plain object.`);return ze(i.attributes,r),this.emit("edgeAttributesUpdated",{key:i.key,type:"merge",attributes:i.attributes,data:r}),this}}function Pl(a,n,t){a.prototype[n]=function(e,r){let i;if(this.type!=="mixed"&&t!=="mixed"&&t!==this.type)throw new se(`Graph.${n}: cannot find this type of edges in your ${this.type} graph.`);if(arguments.length>2){if(this.multi)throw new se(`Graph.${n}: cannot use a {source,target} combo when asking about an edge's attributes in a MultiGraph since we cannot infer the one you want information about.`);let o=""+e,s=""+r;if(r=arguments[2],i=Qe(this,o,s,t),!i)throw new X(`Graph.${n}: could not find an edge for the given path ("${o}" - "${s}").`)}else{if(t!=="mixed")throw new se(`Graph.${n}: calling this method with only a key (vs. a source and target) does not make sense since an edge with this key could have the other type.`);if(e=""+e,i=this._edges.get(e),!i)throw new X(`Graph.${n}: could not find the "${e}" edge in the graph.`)}if(typeof r!="function")throw new te(`Graph.${n}: provided updater is not a function.`);return i.attributes=r(i.attributes),this.emit("edgeAttributesUpdated",{key:i.key,type:"update",attributes:i.attributes}),this}}var Fl=[{name:a=>`get${a}Attribute`,attacher:El},{name:a=>`get${a}Attributes`,attacher:wl},{name:a=>`has${a}Attribute`,attacher:Al},{name:a=>`set${a}Attribute`,attacher:Dl},{name:a=>`update${a}Attribute`,attacher:Rl},{name:a=>`remove${a}Attribute`,attacher:Cl},{name:a=>`replace${a}Attributes`,attacher:kl},{name:a=>`merge${a}Attributes`,attacher:Ll},{name:a=>`update${a}Attributes`,attacher:Pl}];function Il(a){Fl.forEach(function({name:n,attacher:t}){t(a,n("Edge"),"mixed"),t(a,n("DirectedEdge"),"directed"),t(a,n("UndirectedEdge"),"undirected")})}var Nl=[{name:"edges",type:"mixed"},{name:"inEdges",type:"directed",direction:"in"},{name:"outEdges",type:"directed",direction:"out"},{name:"inboundEdges",type:"mixed",direction:"in"},{name:"outboundEdges",type:"mixed",direction:"out"},{name:"directedEdges",type:"directed"},{name:"undirectedEdges",type:"undirected"}];function Ml(a,n,t,e){let r=!1;for(let i in n){if(i===e)continue;let o=n[i];if(r=t(o.key,o.attributes,o.source.key,o.target.key,o.source.attributes,o.target.attributes,o.undirected),a&&r)return o.key}}function Gl(a,n,t,e){let r,i,o,s=!1;for(let l in n)if(l!==e){r=n[l];do{if(i=r.source,o=r.target,s=t(r.key,r.attributes,i.key,o.key,i.attributes,o.attributes,r.undirected),a&&s)return r.key;r=r.next}while(r!==void 0)}}function Wa(a,n){let t=Object.keys(a),e=t.length,r,i=0;return{[Symbol.iterator](){return this},next(){do if(r)r=r.next;else{if(i>=e)return{done:!0};let o=t[i++];if(o===n){r=void 0;continue}r=a[o]}while(!r);return{done:!1,value:{edge:r.key,attributes:r.attributes,source:r.source.key,target:r.target.key,sourceAttributes:r.source.attributes,targetAttributes:r.target.attributes,undirected:r.undirected}}}}}function zl(a,n,t,e){let r=n[t];if(!r)return;let i=r.source,o=r.target;if(e(r.key,r.attributes,i.key,o.key,i.attributes,o.attributes,r.undirected)&&a)return r.key}function Bl(a,n,t,e){let r=n[t];if(!r)return;let i=!1;do{if(i=e(r.key,r.attributes,r.source.key,r.target.key,r.source.attributes,r.target.attributes,r.undirected),a&&i)return r.key;r=r.next}while(r!==void 0)}function Oa(a,n){let t=a[n];if(t.next!==void 0)return{[Symbol.iterator](){return this},next(){if(!t)return{done:!0};let r={edge:t.key,attributes:t.attributes,source:t.source.key,target:t.target.key,sourceAttributes:t.source.attributes,targetAttributes:t.target.attributes,undirected:t.undirected};return t=t.next,{done:!1,value:r}}};let e=!1;return{[Symbol.iterator](){return this},next(){return e===!0?{done:!0}:(e=!0,{done:!1,value:{edge:t.key,attributes:t.attributes,source:t.source.key,target:t.target.key,sourceAttributes:t.source.attributes,targetAttributes:t.target.attributes,undirected:t.undirected}})}}}function Wl(a,n){if(a.size===0)return[];if(n==="mixed"||n===a.type)return Array.from(a._edges.keys());let t=n==="undirected"?a.undirectedSize:a.directedSize,e=new Array(t),r=n==="undirected",i=a._edges.values(),o=0,s,l;for(;s=i.next(),s.done!==!0;)l=s.value,l.undirected===r&&(e[o++]=l.key);return e}function xi(a,n,t,e){if(n.size===0)return;let r=t!=="mixed"&&t!==n.type,i=t==="undirected",o,s,l=!1,d=n._edges.values();for(;o=d.next(),o.done!==!0;){if(s=o.value,r&&s.undirected!==i)continue;let{key:u,attributes:c,source:f,target:h}=s;if(l=e(u,c,f.key,h.key,f.attributes,h.attributes,s.undirected),a&&l)return u}}function Ol(a,n){if(a.size===0)return qt();let t=n!=="mixed"&&n!==a.type,e=n==="undirected",r=a._edges.values();return{[Symbol.iterator](){return this},next(){let i,o;for(;;){if(i=r.next(),i.done)return i;if(o=i.value,!(t&&o.undirected!==e))break}return{value:{edge:o.key,attributes:o.attributes,source:o.source.key,target:o.target.key,sourceAttributes:o.source.attributes,targetAttributes:o.target.attributes,undirected:o.undirected},done:!1}}}}function Ua(a,n,t,e,r,i){let o=n?Gl:Ml,s;if(t!=="undirected"&&(e!=="out"&&(s=o(a,r.in,i),a&&s)||e!=="in"&&(s=o(a,r.out,i,e?void 0:r.key),a&&s))||t!=="directed"&&(s=o(a,r.undirected,i),a&&s))return s}function Ul(a,n,t,e){let r=[];return Ua(!1,a,n,t,e,function(i){r.push(i)}),r}function Hl(a,n,t){let e=qt();return a!=="undirected"&&(n!=="out"&&typeof t.in<"u"&&(e=ht(e,Wa(t.in))),n!=="in"&&typeof t.out<"u"&&(e=ht(e,Wa(t.out,n?void 0:t.key)))),a!=="directed"&&typeof t.undirected<"u"&&(e=ht(e,Wa(t.undirected))),e}function Ha(a,n,t,e,r,i,o){let s=t?Bl:zl,l;if(n!=="undirected"&&(typeof r.in<"u"&&e!=="out"&&(l=s(a,r.in,i,o),a&&l)||typeof r.out<"u"&&e!=="in"&&(e||r.key!==i)&&(l=s(a,r.out,i,o),a&&l))||n!=="directed"&&typeof r.undirected<"u"&&(l=s(a,r.undirected,i,o),a&&l))return l}function $l(a,n,t,e,r){let i=[];return Ha(!1,a,n,t,e,r,function(o){i.push(o)}),i}function Vl(a,n,t,e){let r=qt();return a!=="undirected"&&(typeof t.in<"u"&&n!=="out"&&e in t.in&&(r=ht(r,Oa(t.in,e))),typeof t.out<"u"&&n!=="in"&&e in t.out&&(n||t.key!==e)&&(r=ht(r,Oa(t.out,e)))),a!=="directed"&&typeof t.undirected<"u"&&e in t.undirected&&(r=ht(r,Oa(t.undirected,e))),r}function ql(a,n){let{name:t,type:e,direction:r}=n;a.prototype[t]=function(i,o){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return[];if(!arguments.length)return Wl(this,e);if(arguments.length===1){i=""+i;let s=this._nodes.get(i);if(typeof s>"u")throw new X(`Graph.${t}: could not find the "${i}" node in the graph.`);return Ul(this.multi,e==="mixed"?this.type:e,r,s)}if(arguments.length===2){i=""+i,o=""+o;let s=this._nodes.get(i);if(!s)throw new X(`Graph.${t}:  could not find the "${i}" source node in the graph.`);if(!this._nodes.has(o))throw new X(`Graph.${t}:  could not find the "${o}" target node in the graph.`);return $l(e,this.multi,r,s,o)}throw new te(`Graph.${t}: too many arguments (expecting 0, 1 or 2 and got ${arguments.length}).`)}}function jl(a,n){let{name:t,type:e,direction:r}=n,i="forEach"+t[0].toUpperCase()+t.slice(1,-1);a.prototype[i]=function(d,u,c){if(!(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)){if(arguments.length===1)return c=d,xi(!1,this,e,c);if(arguments.length===2){d=""+d,c=u;let f=this._nodes.get(d);if(typeof f>"u")throw new X(`Graph.${i}: could not find the "${d}" node in the graph.`);return Ua(!1,this.multi,e==="mixed"?this.type:e,r,f,c)}if(arguments.length===3){d=""+d,u=""+u;let f=this._nodes.get(d);if(!f)throw new X(`Graph.${i}:  could not find the "${d}" source node in the graph.`);if(!this._nodes.has(u))throw new X(`Graph.${i}:  could not find the "${u}" target node in the graph.`);return Ha(!1,e,this.multi,r,f,u,c)}throw new te(`Graph.${i}: too many arguments (expecting 1, 2 or 3 and got ${arguments.length}).`)}};let o="map"+t[0].toUpperCase()+t.slice(1);a.prototype[o]=function(){let d=Array.prototype.slice.call(arguments),u=d.pop(),c;if(d.length===0){let f=0;e!=="directed"&&(f+=this.undirectedSize),e!=="undirected"&&(f+=this.directedSize),c=new Array(f);let h=0;d.push((v,g,m,p,y,x,S)=>{c[h++]=u(v,g,m,p,y,x,S)})}else c=[],d.push((f,h,v,g,m,p,y)=>{c.push(u(f,h,v,g,m,p,y))});return this[i].apply(this,d),c};let s="filter"+t[0].toUpperCase()+t.slice(1);a.prototype[s]=function(){let d=Array.prototype.slice.call(arguments),u=d.pop(),c=[];return d.push((f,h,v,g,m,p,y)=>{u(f,h,v,g,m,p,y)&&c.push(f)}),this[i].apply(this,d),c};let l="reduce"+t[0].toUpperCase()+t.slice(1);a.prototype[l]=function(){let d=Array.prototype.slice.call(arguments);if(d.length<2||d.length>4)throw new te(`Graph.${l}: invalid number of arguments (expecting 2, 3 or 4 and got ${d.length}).`);if(typeof d[d.length-1]=="function"&&typeof d[d.length-2]!="function")throw new te(`Graph.${l}: missing initial value. You must provide it because the callback takes more than one argument and we cannot infer the initial value from the first iteration, as you could with a simple array.`);let u,c;d.length===2?(u=d[0],c=d[1],d=[]):d.length===3?(u=d[1],c=d[2],d=[d[0]]):d.length===4&&(u=d[2],c=d[3],d=[d[0],d[1]]);let f=c;return d.push((h,v,g,m,p,y,x)=>{f=u(f,h,v,g,m,p,y,x)}),this[i].apply(this,d),f}}function Xl(a,n){let{name:t,type:e,direction:r}=n,i="find"+t[0].toUpperCase()+t.slice(1,-1);a.prototype[i]=function(l,d,u){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return!1;if(arguments.length===1)return u=l,xi(!0,this,e,u);if(arguments.length===2){l=""+l,u=d;let c=this._nodes.get(l);if(typeof c>"u")throw new X(`Graph.${i}: could not find the "${l}" node in the graph.`);return Ua(!0,this.multi,e==="mixed"?this.type:e,r,c,u)}if(arguments.length===3){l=""+l,d=""+d;let c=this._nodes.get(l);if(!c)throw new X(`Graph.${i}:  could not find the "${l}" source node in the graph.`);if(!this._nodes.has(d))throw new X(`Graph.${i}:  could not find the "${d}" target node in the graph.`);return Ha(!0,e,this.multi,r,c,d,u)}throw new te(`Graph.${i}: too many arguments (expecting 1, 2 or 3 and got ${arguments.length}).`)};let o="some"+t[0].toUpperCase()+t.slice(1,-1);a.prototype[o]=function(){let l=Array.prototype.slice.call(arguments),d=l.pop();return l.push((c,f,h,v,g,m,p)=>d(c,f,h,v,g,m,p)),!!this[i].apply(this,l)};let s="every"+t[0].toUpperCase()+t.slice(1,-1);a.prototype[s]=function(){let l=Array.prototype.slice.call(arguments),d=l.pop();return l.push((c,f,h,v,g,m,p)=>!d(c,f,h,v,g,m,p)),!this[i].apply(this,l)}}function Yl(a,n){let{name:t,type:e,direction:r}=n,i=t.slice(0,-1)+"Entries";a.prototype[i]=function(o,s){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return qt();if(!arguments.length)return Ol(this,e);if(arguments.length===1){o=""+o;let l=this._nodes.get(o);if(!l)throw new X(`Graph.${i}: could not find the "${o}" node in the graph.`);return Hl(e,r,l)}if(arguments.length===2){o=""+o,s=""+s;let l=this._nodes.get(o);if(!l)throw new X(`Graph.${i}:  could not find the "${o}" source node in the graph.`);if(!this._nodes.has(s))throw new X(`Graph.${i}:  could not find the "${s}" target node in the graph.`);return Vl(e,r,l,s)}throw new te(`Graph.${i}: too many arguments (expecting 0, 1 or 2 and got ${arguments.length}).`)}}function Kl(a){Nl.forEach(n=>{ql(a,n),jl(a,n),Xl(a,n),Yl(a,n)})}var Zl=[{name:"neighbors",type:"mixed"},{name:"inNeighbors",type:"directed",direction:"in"},{name:"outNeighbors",type:"directed",direction:"out"},{name:"inboundNeighbors",type:"mixed",direction:"in"},{name:"outboundNeighbors",type:"mixed",direction:"out"},{name:"directedNeighbors",type:"directed"},{name:"undirectedNeighbors",type:"undirected"}];function Yn(){this.A=null,this.B=null}Yn.prototype.wrap=function(a){this.A===null?this.A=a:this.B===null&&(this.B=a)};Yn.prototype.has=function(a){return this.A!==null&&a in this.A||this.B!==null&&a in this.B};function bn(a,n,t,e,r){for(let i in e){let o=e[i],s=o.source,l=o.target,d=s===t?l:s;if(n&&n.has(d.key))continue;let u=r(d.key,d.attributes);if(a&&u)return d.key}}function $a(a,n,t,e,r){if(n!=="mixed"){if(n==="undirected")return bn(a,null,e,e.undirected,r);if(typeof t=="string")return bn(a,null,e,e[t],r)}let i=new Yn,o;if(n!=="undirected"){if(t!=="out"){if(o=bn(a,null,e,e.in,r),a&&o)return o;i.wrap(e.in)}if(t!=="in"){if(o=bn(a,i,e,e.out,r),a&&o)return o;i.wrap(e.out)}}if(n!=="directed"&&(o=bn(a,i,e,e.undirected,r),a&&o))return o}function Ql(a,n,t){if(a!=="mixed"){if(a==="undirected")return Object.keys(t.undirected);if(typeof n=="string")return Object.keys(t[n])}let e=[];return $a(!1,a,n,t,function(r){e.push(r)}),e}function xn(a,n,t){let e=Object.keys(t),r=e.length,i=0;return{[Symbol.iterator](){return this},next(){let o=null;do{if(i>=r)return a&&a.wrap(t),{done:!0};let s=t[e[i++]],l=s.source,d=s.target;if(o=l===n?d:l,a&&a.has(o.key)){o=null;continue}}while(o===null);return{done:!1,value:{neighbor:o.key,attributes:o.attributes}}}}}function Jl(a,n,t){if(a!=="mixed"){if(a==="undirected")return xn(null,t,t.undirected);if(typeof n=="string")return xn(null,t,t[n])}let e=qt(),r=new Yn;return a!=="undirected"&&(n!=="out"&&(e=ht(e,xn(r,t,t.in))),n!=="in"&&(e=ht(e,xn(r,t,t.out)))),a!=="directed"&&(e=ht(e,xn(r,t,t.undirected))),e}function ed(a,n){let{name:t,type:e,direction:r}=n;a.prototype[t]=function(i){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return[];i=""+i;let o=this._nodes.get(i);if(typeof o>"u")throw new X(`Graph.${t}: could not find the "${i}" node in the graph.`);return Ql(e==="mixed"?this.type:e,r,o)}}function td(a,n){let{name:t,type:e,direction:r}=n,i="forEach"+t[0].toUpperCase()+t.slice(1,-1);a.prototype[i]=function(d,u){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return;d=""+d;let c=this._nodes.get(d);if(typeof c>"u")throw new X(`Graph.${i}: could not find the "${d}" node in the graph.`);$a(!1,e==="mixed"?this.type:e,r,c,u)};let o="map"+t[0].toUpperCase()+t.slice(1);a.prototype[o]=function(d,u){let c=[];return this[i](d,(f,h)=>{c.push(u(f,h))}),c};let s="filter"+t[0].toUpperCase()+t.slice(1);a.prototype[s]=function(d,u){let c=[];return this[i](d,(f,h)=>{u(f,h)&&c.push(f)}),c};let l="reduce"+t[0].toUpperCase()+t.slice(1);a.prototype[l]=function(d,u,c){if(arguments.length<3)throw new te(`Graph.${l}: missing initial value. You must provide it because the callback takes more than one argument and we cannot infer the initial value from the first iteration, as you could with a simple array.`);let f=c;return this[i](d,(h,v)=>{f=u(f,h,v)}),f}}function nd(a,n){let{name:t,type:e,direction:r}=n,i=t[0].toUpperCase()+t.slice(1,-1),o="find"+i;a.prototype[o]=function(d,u){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return;d=""+d;let c=this._nodes.get(d);if(typeof c>"u")throw new X(`Graph.${o}: could not find the "${d}" node in the graph.`);return $a(!0,e==="mixed"?this.type:e,r,c,u)};let s="some"+i;a.prototype[s]=function(d,u){return!!this[o](d,u)};let l="every"+i;a.prototype[l]=function(d,u){return!this[o](d,(f,h)=>!u(f,h))}}function ad(a,n){let{name:t,type:e,direction:r}=n,i=t.slice(0,-1)+"Entries";a.prototype[i]=function(o){if(e!=="mixed"&&this.type!=="mixed"&&e!==this.type)return qt();o=""+o;let s=this._nodes.get(o);if(typeof s>"u")throw new X(`Graph.${i}: could not find the "${o}" node in the graph.`);return Jl(e==="mixed"?this.type:e,r,s)}}function rd(a){Zl.forEach(n=>{ed(a,n),td(a,n),nd(a,n),ad(a,n)})}function Hn(a,n,t,e,r){let i=e._nodes.values(),o=e.type,s,l,d,u,c,f,h;for(;s=i.next(),s.done!==!0;){let v=!1;if(l=s.value,o!=="undirected"){u=l.out;for(d in u){c=u[d];do{if(f=c.target,v=!0,h=r(l.key,f.key,l.attributes,f.attributes,c.key,c.attributes,c.undirected),a&&h)return c;c=c.next}while(c)}}if(o!=="directed"){u=l.undirected;for(d in u)if(!(n&&l.key>d)){c=u[d];do{if(f=c.target,f.key!==d&&(f=c.source),v=!0,h=r(l.key,f.key,l.attributes,f.attributes,c.key,c.attributes,c.undirected),a&&h)return c;c=c.next}while(c)}}if(t&&!v&&(h=r(l.key,null,l.attributes,null,null,null,null),a&&h))return null}}function id(a,n){let t={key:a};return fi(n.attributes)||(t.attributes=ze({},n.attributes)),t}function od(a,n,t){let e={key:n,source:t.source.key,target:t.target.key};return fi(t.attributes)||(e.attributes=ze({},t.attributes)),a==="mixed"&&t.undirected&&(e.undirected=!0),e}function sd(a){if(!Ue(a))throw new te('Graph.import: invalid serialized node. A serialized node should be a plain object with at least a "key" property.');if(!("key"in a))throw new te("Graph.import: serialized node is missing its key.");if("attributes"in a&&(!Ue(a.attributes)||a.attributes===null))throw new te("Graph.import: invalid attributes. Attributes should be a plain object, null or omitted.")}function ld(a){if(!Ue(a))throw new te('Graph.import: invalid serialized edge. A serialized edge should be a plain object with at least a "source" & "target" property.');if(!("source"in a))throw new te("Graph.import: serialized edge is missing its source.");if(!("target"in a))throw new te("Graph.import: serialized edge is missing its target.");if("attributes"in a&&(!Ue(a.attributes)||a.attributes===null))throw new te("Graph.import: invalid attributes. Attributes should be a plain object, null or omitted.");if("undirected"in a&&typeof a.undirected!="boolean")throw new te("Graph.import: invalid undirectedness information. Undirected should be boolean or omitted.")}var dd=cl(),ud=new Set(["directed","undirected","mixed"]),ui=new Set(["domain","_events","_eventsCount","_maxListeners"]),cd=[{name:a=>`${a}Edge`,generateKey:!0},{name:a=>`${a}DirectedEdge`,generateKey:!0,type:"directed"},{name:a=>`${a}UndirectedEdge`,generateKey:!0,type:"undirected"},{name:a=>`${a}EdgeWithKey`},{name:a=>`${a}DirectedEdgeWithKey`,type:"directed"},{name:a=>`${a}UndirectedEdgeWithKey`,type:"undirected"}],hd={allowSelfLoops:!0,multi:!1,type:"mixed"};function fd(a,n,t){if(t&&!Ue(t))throw new te(`Graph.addNode: invalid attributes. Expecting an object but got "${t}"`);if(n=""+n,t=t||{},a._nodes.has(n))throw new se(`Graph.addNode: the "${n}" node already exist in the graph.`);let e=new a.NodeDataClass(n,t);return a._nodes.set(n,e),a.emit("nodeAdded",{key:n,attributes:t}),e}function ci(a,n,t){let e=new a.NodeDataClass(n,t);return a._nodes.set(n,e),a.emit("nodeAdded",{key:n,attributes:t}),e}function _i(a,n,t,e,r,i,o,s){if(!e&&a.type==="undirected")throw new se(`Graph.${n}: you cannot add a directed edge to an undirected graph. Use the #.addEdge or #.addUndirectedEdge instead.`);if(e&&a.type==="directed")throw new se(`Graph.${n}: you cannot add an undirected edge to a directed graph. Use the #.addEdge or #.addDirectedEdge instead.`);if(s&&!Ue(s))throw new te(`Graph.${n}: invalid attributes. Expecting an object but got "${s}"`);if(i=""+i,o=""+o,s=s||{},!a.allowSelfLoops&&i===o)throw new se(`Graph.${n}: source & target are the same ("${i}"), thus creating a loop explicitly forbidden by this graph 'allowSelfLoops' option set to false.`);let l=a._nodes.get(i),d=a._nodes.get(o);if(!l)throw new X(`Graph.${n}: source node "${i}" not found.`);if(!d)throw new X(`Graph.${n}: target node "${o}" not found.`);let u={key:null,undirected:e,source:i,target:o,attributes:s};if(t)r=a._edgeKeyGenerator();else if(r=""+r,a._edges.has(r))throw new se(`Graph.${n}: the "${r}" edge already exists in the graph.`);if(!a.multi&&(e?typeof l.undirected[o]<"u":typeof l.out[o]<"u"))throw new se(`Graph.${n}: an edge linking "${i}" to "${o}" already exists. If you really want to add multiple edges linking those nodes, you should create a multi graph by using the 'multi' option.`);let c=new jt(e,r,l,d,s);a._edges.set(r,c);let f=i===o;return e?(l.undirectedDegree++,d.undirectedDegree++,f&&(l.undirectedLoops++,a._undirectedSelfLoopCount++)):(l.outDegree++,d.inDegree++,f&&(l.directedLoops++,a._directedSelfLoopCount++)),a.multi?c.attachMulti():c.attach(),e?a._undirectedSize++:a._directedSize++,u.key=r,a.emit("edgeAdded",u),r}function gd(a,n,t,e,r,i,o,s,l){if(!e&&a.type==="undirected")throw new se(`Graph.${n}: you cannot merge/update a directed edge to an undirected graph. Use the #.mergeEdge/#.updateEdge or #.addUndirectedEdge instead.`);if(e&&a.type==="directed")throw new se(`Graph.${n}: you cannot merge/update an undirected edge to a directed graph. Use the #.mergeEdge/#.updateEdge or #.addDirectedEdge instead.`);if(s){if(l){if(typeof s!="function")throw new te(`Graph.${n}: invalid updater function. Expecting a function but got "${s}"`)}else if(!Ue(s))throw new te(`Graph.${n}: invalid attributes. Expecting an object but got "${s}"`)}i=""+i,o=""+o;let d;if(l&&(d=s,s=void 0),!a.allowSelfLoops&&i===o)throw new se(`Graph.${n}: source & target are the same ("${i}"), thus creating a loop explicitly forbidden by this graph 'allowSelfLoops' option set to false.`);let u=a._nodes.get(i),c=a._nodes.get(o),f,h;if(!t&&(f=a._edges.get(r),f)){if((f.source.key!==i||f.target.key!==o)&&(!e||f.source.key!==o||f.target.key!==i))throw new se(`Graph.${n}: inconsistency detected when attempting to merge the "${r}" edge with "${i}" source & "${o}" target vs. ("${f.source.key}", "${f.target.key}").`);h=f}if(!h&&!a.multi&&u&&(h=e?u.undirected[o]:u.out[o]),h){let y=[h.key,!1,!1,!1];if(l?!d:!s)return y;if(l){let x=h.attributes;h.attributes=d(x),a.emit("edgeAttributesUpdated",{type:"replace",key:h.key,attributes:h.attributes})}else ze(h.attributes,s),a.emit("edgeAttributesUpdated",{type:"merge",key:h.key,attributes:h.attributes,data:s});return y}s=s||{},l&&d&&(s=d(s));let v={key:null,undirected:e,source:i,target:o,attributes:s};if(t)r=a._edgeKeyGenerator();else if(r=""+r,a._edges.has(r))throw new se(`Graph.${n}: the "${r}" edge already exists in the graph.`);let g=!1,m=!1;u||(u=ci(a,i,{}),g=!0,i===o&&(c=u,m=!0)),c||(c=ci(a,o,{}),m=!0),f=new jt(e,r,u,c,s),a._edges.set(r,f);let p=i===o;return e?(u.undirectedDegree++,c.undirectedDegree++,p&&(u.undirectedLoops++,a._undirectedSelfLoopCount++)):(u.outDegree++,c.inDegree++,p&&(u.directedLoops++,a._directedSelfLoopCount++)),a.multi?f.attachMulti():f.attach(),e?a._undirectedSize++:a._directedSize++,v.key=r,a.emit("edgeAdded",v),[r,!0,g,m]}function Vt(a,n){a._edges.delete(n.key);let{source:t,target:e,attributes:r}=n,i=n.undirected,o=t===e;i?(t.undirectedDegree--,e.undirectedDegree--,o&&(t.undirectedLoops--,a._undirectedSelfLoopCount--)):(t.outDegree--,e.inDegree--,o&&(t.directedLoops--,a._directedSelfLoopCount--)),a.multi?n.detachMulti():n.detach(),i?a._undirectedSize--:a._directedSize--,a.emit("edgeDropped",{key:n.key,attributes:r,source:t.key,target:e.key,undirected:i})}var De=class a extends hi.EventEmitter{constructor(n){if(super(),n=ze({},hd,n),typeof n.multi!="boolean")throw new te(`Graph.constructor: invalid 'multi' option. Expecting a boolean but got "${n.multi}".`);if(!ud.has(n.type))throw new te(`Graph.constructor: invalid 'type' option. Should be one of "mixed", "directed" or "undirected" but got "${n.type}".`);if(typeof n.allowSelfLoops!="boolean")throw new te(`Graph.constructor: invalid 'allowSelfLoops' option. Expecting a boolean but got "${n.allowSelfLoops}".`);let t=n.type==="mixed"?gi:n.type==="directed"?pi:vi;Ze(this,"NodeDataClass",t);let e="geid_"+dd()+"_",r=0,i=()=>{let o;do o=e+r++;while(this._edges.has(o));return o};Ze(this,"_attributes",{}),Ze(this,"_nodes",new Map),Ze(this,"_edges",new Map),Ze(this,"_directedSize",0),Ze(this,"_undirectedSize",0),Ze(this,"_directedSelfLoopCount",0),Ze(this,"_undirectedSelfLoopCount",0),Ze(this,"_edgeKeyGenerator",i),Ze(this,"_options",n),ui.forEach(o=>Ze(this,o,this[o])),at(this,"order",()=>this._nodes.size),at(this,"size",()=>this._edges.size),at(this,"directedSize",()=>this._directedSize),at(this,"undirectedSize",()=>this._undirectedSize),at(this,"selfLoopCount",()=>this._directedSelfLoopCount+this._undirectedSelfLoopCount),at(this,"directedSelfLoopCount",()=>this._directedSelfLoopCount),at(this,"undirectedSelfLoopCount",()=>this._undirectedSelfLoopCount),at(this,"multi",this._options.multi),at(this,"type",this._options.type),at(this,"allowSelfLoops",this._options.allowSelfLoops),at(this,"implementation",()=>"graphology")}_resetInstanceCounters(){this._directedSize=0,this._undirectedSize=0,this._directedSelfLoopCount=0,this._undirectedSelfLoopCount=0}hasNode(n){return this._nodes.has(""+n)}hasDirectedEdge(n,t){if(this.type==="undirected")return!1;if(arguments.length===1){let e=""+n,r=this._edges.get(e);return!!r&&!r.undirected}else if(arguments.length===2){n=""+n,t=""+t;let e=this._nodes.get(n);return e?e.out.hasOwnProperty(t):!1}throw new te(`Graph.hasDirectedEdge: invalid arity (${arguments.length}, instead of 1 or 2). You can either ask for an edge id or for the existence of an edge between a source & a target.`)}hasUndirectedEdge(n,t){if(this.type==="directed")return!1;if(arguments.length===1){let e=""+n,r=this._edges.get(e);return!!r&&r.undirected}else if(arguments.length===2){n=""+n,t=""+t;let e=this._nodes.get(n);return e?e.undirected.hasOwnProperty(t):!1}throw new te(`Graph.hasDirectedEdge: invalid arity (${arguments.length}, instead of 1 or 2). You can either ask for an edge id or for the existence of an edge between a source & a target.`)}hasEdge(n,t){if(arguments.length===1){let e=""+n;return this._edges.has(e)}else if(arguments.length===2){n=""+n,t=""+t;let e=this._nodes.get(n);return e?typeof e.out<"u"&&e.out.hasOwnProperty(t)||typeof e.undirected<"u"&&e.undirected.hasOwnProperty(t):!1}throw new te(`Graph.hasEdge: invalid arity (${arguments.length}, instead of 1 or 2). You can either ask for an edge id or for the existence of an edge between a source & a target.`)}directedEdge(n,t){if(this.type==="undirected")return;if(n=""+n,t=""+t,this.multi)throw new se("Graph.directedEdge: this method is irrelevant with multigraphs since there might be multiple edges between source & target. See #.directedEdges instead.");let e=this._nodes.get(n);if(!e)throw new X(`Graph.directedEdge: could not find the "${n}" source node in the graph.`);if(!this._nodes.has(t))throw new X(`Graph.directedEdge: could not find the "${t}" target node in the graph.`);let r=e.out&&e.out[t]||void 0;if(r)return r.key}undirectedEdge(n,t){if(this.type==="directed")return;if(n=""+n,t=""+t,this.multi)throw new se("Graph.undirectedEdge: this method is irrelevant with multigraphs since there might be multiple edges between source & target. See #.undirectedEdges instead.");let e=this._nodes.get(n);if(!e)throw new X(`Graph.undirectedEdge: could not find the "${n}" source node in the graph.`);if(!this._nodes.has(t))throw new X(`Graph.undirectedEdge: could not find the "${t}" target node in the graph.`);let r=e.undirected&&e.undirected[t]||void 0;if(r)return r.key}edge(n,t){if(this.multi)throw new se("Graph.edge: this method is irrelevant with multigraphs since there might be multiple edges between source & target. See #.edges instead.");n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.edge: could not find the "${n}" source node in the graph.`);if(!this._nodes.has(t))throw new X(`Graph.edge: could not find the "${t}" target node in the graph.`);let r=e.out&&e.out[t]||e.undirected&&e.undirected[t]||void 0;if(r)return r.key}areDirectedNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areDirectedNeighbors: could not find the "${n}" node in the graph.`);return this.type==="undirected"?!1:t in e.in||t in e.out}areOutNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areOutNeighbors: could not find the "${n}" node in the graph.`);return this.type==="undirected"?!1:t in e.out}areInNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areInNeighbors: could not find the "${n}" node in the graph.`);return this.type==="undirected"?!1:t in e.in}areUndirectedNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areUndirectedNeighbors: could not find the "${n}" node in the graph.`);return this.type==="directed"?!1:t in e.undirected}areNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areNeighbors: could not find the "${n}" node in the graph.`);return this.type!=="undirected"&&(t in e.in||t in e.out)||this.type!=="directed"&&t in e.undirected}areInboundNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areInboundNeighbors: could not find the "${n}" node in the graph.`);return this.type!=="undirected"&&t in e.in||this.type!=="directed"&&t in e.undirected}areOutboundNeighbors(n,t){n=""+n,t=""+t;let e=this._nodes.get(n);if(!e)throw new X(`Graph.areOutboundNeighbors: could not find the "${n}" node in the graph.`);return this.type!=="undirected"&&t in e.out||this.type!=="directed"&&t in e.undirected}inDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.inDegree: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.inDegree}outDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.outDegree: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.outDegree}directedDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.directedDegree: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.inDegree+t.outDegree}undirectedDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.undirectedDegree: could not find the "${n}" node in the graph.`);return this.type==="directed"?0:t.undirectedDegree}inboundDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.inboundDegree: could not find the "${n}" node in the graph.`);let e=0;return this.type!=="directed"&&(e+=t.undirectedDegree),this.type!=="undirected"&&(e+=t.inDegree),e}outboundDegree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.outboundDegree: could not find the "${n}" node in the graph.`);let e=0;return this.type!=="directed"&&(e+=t.undirectedDegree),this.type!=="undirected"&&(e+=t.outDegree),e}degree(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.degree: could not find the "${n}" node in the graph.`);let e=0;return this.type!=="directed"&&(e+=t.undirectedDegree),this.type!=="undirected"&&(e+=t.inDegree+t.outDegree),e}inDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.inDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.inDegree-t.directedLoops}outDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.outDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.outDegree-t.directedLoops}directedDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.directedDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);return this.type==="undirected"?0:t.inDegree+t.outDegree-t.directedLoops*2}undirectedDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.undirectedDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);return this.type==="directed"?0:t.undirectedDegree-t.undirectedLoops*2}inboundDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.inboundDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);let e=0,r=0;return this.type!=="directed"&&(e+=t.undirectedDegree,r+=t.undirectedLoops*2),this.type!=="undirected"&&(e+=t.inDegree,r+=t.directedLoops),e-r}outboundDegreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.outboundDegreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);let e=0,r=0;return this.type!=="directed"&&(e+=t.undirectedDegree,r+=t.undirectedLoops*2),this.type!=="undirected"&&(e+=t.outDegree,r+=t.directedLoops),e-r}degreeWithoutSelfLoops(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.degreeWithoutSelfLoops: could not find the "${n}" node in the graph.`);let e=0,r=0;return this.type!=="directed"&&(e+=t.undirectedDegree,r+=t.undirectedLoops*2),this.type!=="undirected"&&(e+=t.inDegree+t.outDegree,r+=t.directedLoops*2),e-r}source(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.source: could not find the "${n}" edge in the graph.`);return t.source.key}target(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.target: could not find the "${n}" edge in the graph.`);return t.target.key}extremities(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.extremities: could not find the "${n}" edge in the graph.`);return[t.source.key,t.target.key]}opposite(n,t){n=""+n,t=""+t;let e=this._edges.get(t);if(!e)throw new X(`Graph.opposite: could not find the "${t}" edge in the graph.`);let r=e.source.key,i=e.target.key;if(n===r)return i;if(n===i)return r;throw new X(`Graph.opposite: the "${n}" node is not attached to the "${t}" edge (${r}, ${i}).`)}hasExtremity(n,t){n=""+n,t=""+t;let e=this._edges.get(n);if(!e)throw new X(`Graph.hasExtremity: could not find the "${n}" edge in the graph.`);return e.source.key===t||e.target.key===t}isUndirected(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.isUndirected: could not find the "${n}" edge in the graph.`);return t.undirected}isDirected(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.isDirected: could not find the "${n}" edge in the graph.`);return!t.undirected}isSelfLoop(n){n=""+n;let t=this._edges.get(n);if(!t)throw new X(`Graph.isSelfLoop: could not find the "${n}" edge in the graph.`);return t.source===t.target}addNode(n,t){return fd(this,n,t).key}mergeNode(n,t){if(t&&!Ue(t))throw new te(`Graph.mergeNode: invalid attributes. Expecting an object but got "${t}"`);n=""+n,t=t||{};let e=this._nodes.get(n);return e?(t&&(ze(e.attributes,t),this.emit("nodeAttributesUpdated",{type:"merge",key:n,attributes:e.attributes,data:t})),[n,!1]):(e=new this.NodeDataClass(n,t),this._nodes.set(n,e),this.emit("nodeAdded",{key:n,attributes:t}),[n,!0])}updateNode(n,t){if(t&&typeof t!="function")throw new te(`Graph.updateNode: invalid updater function. Expecting a function but got "${t}"`);n=""+n;let e=this._nodes.get(n);if(e){if(t){let i=e.attributes;e.attributes=t(i),this.emit("nodeAttributesUpdated",{type:"replace",key:n,attributes:e.attributes})}return[n,!1]}let r=t?t({}):{};return e=new this.NodeDataClass(n,r),this._nodes.set(n,e),this.emit("nodeAdded",{key:n,attributes:r}),[n,!0]}dropNode(n){n=""+n;let t=this._nodes.get(n);if(!t)throw new X(`Graph.dropNode: could not find the "${n}" node in the graph.`);let e;if(this.type!=="undirected"){for(let r in t.out){e=t.out[r];do Vt(this,e),e=e.next;while(e)}for(let r in t.in){e=t.in[r];do Vt(this,e),e=e.next;while(e)}}if(this.type!=="directed")for(let r in t.undirected){e=t.undirected[r];do Vt(this,e),e=e.next;while(e)}this._nodes.delete(n),this.emit("nodeDropped",{key:n,attributes:t.attributes})}dropEdge(n){let t;if(arguments.length>1){let e=""+arguments[0],r=""+arguments[1];if(t=Qe(this,e,r,this.type),!t)throw new X(`Graph.dropEdge: could not find the "${e}" -> "${r}" edge in the graph.`)}else if(n=""+n,t=this._edges.get(n),!t)throw new X(`Graph.dropEdge: could not find the "${n}" edge in the graph.`);return Vt(this,t),this}dropDirectedEdge(n,t){if(arguments.length<2)throw new se("Graph.dropDirectedEdge: it does not make sense to try and drop a directed edge by key. What if the edge with this key is undirected? Use #.dropEdge for this purpose instead.");if(this.multi)throw new se("Graph.dropDirectedEdge: cannot use a {source,target} combo when dropping an edge in a MultiGraph since we cannot infer the one you want to delete as there could be multiple ones.");n=""+n,t=""+t;let e=Qe(this,n,t,"directed");if(!e)throw new X(`Graph.dropDirectedEdge: could not find a "${n}" -> "${t}" edge in the graph.`);return Vt(this,e),this}dropUndirectedEdge(n,t){if(arguments.length<2)throw new se("Graph.dropUndirectedEdge: it does not make sense to drop a directed edge by key. What if the edge with this key is undirected? Use #.dropEdge for this purpose instead.");if(this.multi)throw new se("Graph.dropUndirectedEdge: cannot use a {source,target} combo when dropping an edge in a MultiGraph since we cannot infer the one you want to delete as there could be multiple ones.");let e=Qe(this,n,t,"undirected");if(!e)throw new X(`Graph.dropUndirectedEdge: could not find a "${n}" -> "${t}" edge in the graph.`);return Vt(this,e),this}clear(){this._edges.clear(),this._nodes.clear(),this._resetInstanceCounters(),this.emit("cleared")}clearEdges(){let n=this._nodes.values(),t;for(;t=n.next(),t.done!==!0;)t.value.clear();this._edges.clear(),this._resetInstanceCounters(),this.emit("edgesCleared")}getAttribute(n){return this._attributes[n]}getAttributes(){return this._attributes}hasAttribute(n){return this._attributes.hasOwnProperty(n)}setAttribute(n,t){return this._attributes[n]=t,this.emit("attributesUpdated",{type:"set",attributes:this._attributes,name:n}),this}updateAttribute(n,t){if(typeof t!="function")throw new te("Graph.updateAttribute: updater should be a function.");let e=this._attributes[n];return this._attributes[n]=t(e),this.emit("attributesUpdated",{type:"set",attributes:this._attributes,name:n}),this}removeAttribute(n){return delete this._attributes[n],this.emit("attributesUpdated",{type:"remove",attributes:this._attributes,name:n}),this}replaceAttributes(n){if(!Ue(n))throw new te("Graph.replaceAttributes: provided attributes are not a plain object.");return this._attributes=n,this.emit("attributesUpdated",{type:"replace",attributes:this._attributes}),this}mergeAttributes(n){if(!Ue(n))throw new te("Graph.mergeAttributes: provided attributes are not a plain object.");return ze(this._attributes,n),this.emit("attributesUpdated",{type:"merge",attributes:this._attributes,data:n}),this}updateAttributes(n){if(typeof n!="function")throw new te("Graph.updateAttributes: provided updater is not a function.");return this._attributes=n(this._attributes),this.emit("attributesUpdated",{type:"update",attributes:this._attributes}),this}updateEachNodeAttributes(n,t){if(typeof n!="function")throw new te("Graph.updateEachNodeAttributes: expecting an updater function.");if(t&&!di(t))throw new te("Graph.updateEachNodeAttributes: invalid hints. Expecting an object having the following shape: {attributes?: [string]}");let e=this._nodes.values(),r,i;for(;r=e.next(),r.done!==!0;)i=r.value,i.attributes=n(i.key,i.attributes);this.emit("eachNodeAttributesUpdated",{hints:t||null})}updateEachEdgeAttributes(n,t){if(typeof n!="function")throw new te("Graph.updateEachEdgeAttributes: expecting an updater function.");if(t&&!di(t))throw new te("Graph.updateEachEdgeAttributes: invalid hints. Expecting an object having the following shape: {attributes?: [string]}");let e=this._edges.values(),r,i,o,s;for(;r=e.next(),r.done!==!0;)i=r.value,o=i.source,s=i.target,i.attributes=n(i.key,i.attributes,o.key,s.key,o.attributes,s.attributes,i.undirected);this.emit("eachEdgeAttributesUpdated",{hints:t||null})}forEachAdjacencyEntry(n){if(typeof n!="function")throw new te("Graph.forEachAdjacencyEntry: expecting a callback.");Hn(!1,!1,!1,this,n)}forEachAdjacencyEntryWithOrphans(n){if(typeof n!="function")throw new te("Graph.forEachAdjacencyEntryWithOrphans: expecting a callback.");Hn(!1,!1,!0,this,n)}forEachAssymetricAdjacencyEntry(n){if(typeof n!="function")throw new te("Graph.forEachAssymetricAdjacencyEntry: expecting a callback.");Hn(!1,!0,!1,this,n)}forEachAssymetricAdjacencyEntryWithOrphans(n){if(typeof n!="function")throw new te("Graph.forEachAssymetricAdjacencyEntryWithOrphans: expecting a callback.");Hn(!1,!0,!0,this,n)}nodes(){return Array.from(this._nodes.keys())}forEachNode(n){if(typeof n!="function")throw new te("Graph.forEachNode: expecting a callback.");let t=this._nodes.values(),e,r;for(;e=t.next(),e.done!==!0;)r=e.value,n(r.key,r.attributes)}findNode(n){if(typeof n!="function")throw new te("Graph.findNode: expecting a callback.");let t=this._nodes.values(),e,r;for(;e=t.next(),e.done!==!0;)if(r=e.value,n(r.key,r.attributes))return r.key}mapNodes(n){if(typeof n!="function")throw new te("Graph.mapNode: expecting a callback.");let t=this._nodes.values(),e,r,i=new Array(this.order),o=0;for(;e=t.next(),e.done!==!0;)r=e.value,i[o++]=n(r.key,r.attributes);return i}someNode(n){if(typeof n!="function")throw new te("Graph.someNode: expecting a callback.");let t=this._nodes.values(),e,r;for(;e=t.next(),e.done!==!0;)if(r=e.value,n(r.key,r.attributes))return!0;return!1}everyNode(n){if(typeof n!="function")throw new te("Graph.everyNode: expecting a callback.");let t=this._nodes.values(),e,r;for(;e=t.next(),e.done!==!0;)if(r=e.value,!n(r.key,r.attributes))return!1;return!0}filterNodes(n){if(typeof n!="function")throw new te("Graph.filterNodes: expecting a callback.");let t=this._nodes.values(),e,r,i=[];for(;e=t.next(),e.done!==!0;)r=e.value,n(r.key,r.attributes)&&i.push(r.key);return i}reduceNodes(n,t){if(typeof n!="function")throw new te("Graph.reduceNodes: expecting a callback.");if(arguments.length<2)throw new te("Graph.reduceNodes: missing initial value. You must provide it because the callback takes more than one argument and we cannot infer the initial value from the first iteration, as you could with a simple array.");let e=t,r=this._nodes.values(),i,o;for(;i=r.next(),i.done!==!0;)o=i.value,e=n(e,o.key,o.attributes);return e}nodeEntries(){let n=this._nodes.values();return{[Symbol.iterator](){return this},next(){let t=n.next();if(t.done)return t;let e=t.value;return{value:{node:e.key,attributes:e.attributes},done:!1}}}}export(){let n=new Array(this._nodes.size),t=0;this._nodes.forEach((r,i)=>{n[t++]=id(i,r)});let e=new Array(this._edges.size);return t=0,this._edges.forEach((r,i)=>{e[t++]=od(this.type,i,r)}),{options:{type:this.type,multi:this.multi,allowSelfLoops:this.allowSelfLoops},attributes:this.getAttributes(),nodes:n,edges:e}}import(n,t=!1){if(n instanceof a)return n.forEachNode((l,d)=>{t?this.mergeNode(l,d):this.addNode(l,d)}),n.forEachEdge((l,d,u,c,f,h,v)=>{t?v?this.mergeUndirectedEdgeWithKey(l,u,c,d):this.mergeDirectedEdgeWithKey(l,u,c,d):v?this.addUndirectedEdgeWithKey(l,u,c,d):this.addDirectedEdgeWithKey(l,u,c,d)}),this;if(!Ue(n))throw new te("Graph.import: invalid argument. Expecting a serialized graph or, alternatively, a Graph instance.");if(n.attributes){if(!Ue(n.attributes))throw new te("Graph.import: invalid attributes. Expecting a plain object.");t?this.mergeAttributes(n.attributes):this.replaceAttributes(n.attributes)}let e,r,i,o,s;if(n.nodes){if(i=n.nodes,!Array.isArray(i))throw new te("Graph.import: invalid nodes. Expecting an array.");for(e=0,r=i.length;e<r;e++){o=i[e],sd(o);let{key:l,attributes:d}=o;t?this.mergeNode(l,d):this.addNode(l,d)}}if(n.edges){let l=!1;if(this.type==="undirected"&&(l=!0),i=n.edges,!Array.isArray(i))throw new te("Graph.import: invalid edges. Expecting an array.");for(e=0,r=i.length;e<r;e++){s=i[e],ld(s);let{source:d,target:u,attributes:c,undirected:f=l}=s,h;"key"in s?(h=t?f?this.mergeUndirectedEdgeWithKey:this.mergeDirectedEdgeWithKey:f?this.addUndirectedEdgeWithKey:this.addDirectedEdgeWithKey,h.call(this,s.key,d,u,c)):(h=t?f?this.mergeUndirectedEdge:this.mergeDirectedEdge:f?this.addUndirectedEdge:this.addDirectedEdge,h.call(this,d,u,c))}}return this}nullCopy(n){let t=new a(ze({},this._options,n));return t.replaceAttributes(ze({},this.getAttributes())),t}emptyCopy(n){let t=this.nullCopy(n);return this._nodes.forEach((e,r)=>{let i=ze({},e.attributes);e=new t.NodeDataClass(r,i),t._nodes.set(r,e)}),t}copy(n){if(n=n||{},typeof n.type=="string"&&n.type!==this.type&&n.type!=="mixed")throw new se(`Graph.copy: cannot create an incompatible copy from "${this.type}" type to "${n.type}" because this would mean losing information about the current graph.`);if(typeof n.multi=="boolean"&&n.multi!==this.multi&&n.multi!==!0)throw new se("Graph.copy: cannot create an incompatible copy by downgrading a multi graph to a simple one because this would mean losing information about the current graph.");if(typeof n.allowSelfLoops=="boolean"&&n.allowSelfLoops!==this.allowSelfLoops&&n.allowSelfLoops!==!0)throw new se("Graph.copy: cannot create an incompatible copy from a graph allowing self loops to one that does not because this would mean losing information about the current graph.");let t=this.emptyCopy(n),e=this._edges.values(),r,i;for(;r=e.next(),r.done!==!0;)i=r.value,_i(t,"copy",!1,i.undirected,i.key,i.source.key,i.target.key,ze({},i.attributes));return t}toJSON(){return this.export()}toString(){return"[object Graph]"}inspect(){let n={};this._nodes.forEach((i,o)=>{n[o]=i.attributes});let t={},e={};this._edges.forEach((i,o)=>{let s=i.undirected?"--":"->",l="",d=i.source.key,u=i.target.key,c;i.undirected&&d>u&&(c=d,d=u,u=c);let f=`(${d})${s}(${u})`;o.startsWith("geid_")?this.multi&&(typeof e[f]>"u"?e[f]=0:e[f]++,l+=`${e[f]}. `):l+=`[${o}]: `,l+=f,t[l]=i.attributes});let r={};for(let i in this)this.hasOwnProperty(i)&&!ui.has(i)&&typeof this[i]!="function"&&typeof i!="symbol"&&(r[i]=this[i]);return r.attributes=this._attributes,r.nodes=n,r.edges=t,Ze(r,"constructor",this.constructor),r}};typeof Symbol<"u"&&(De.prototype[Symbol.for("nodejs.util.inspect.custom")]=De.prototype.inspect);cd.forEach(a=>{["add","merge","update"].forEach(n=>{let t=a.name(n),e=n==="add"?_i:gd;a.generateKey?De.prototype[t]=function(r,i,o){return e(this,t,!0,(a.type||this.type)==="undirected",null,r,i,o,n==="update")}:De.prototype[t]=function(r,i,o,s){return e(this,t,!1,(a.type||this.type)==="undirected",r,i,o,s,n==="update")}})});Sl(De);Il(De);Kl(De);rd(De);var $n=class extends De{constructor(n){let t=ze({type:"directed"},n);if("multi"in t&&t.multi!==!1)throw new te("DirectedGraph.from: inconsistent indication that the graph should be multi in given options!");if(t.type!=="directed")throw new te('DirectedGraph.from: inconsistent "'+t.type+'" type in given options!');super(t)}},Vn=class extends De{constructor(n){let t=ze({type:"undirected"},n);if("multi"in t&&t.multi!==!1)throw new te("UndirectedGraph.from: inconsistent indication that the graph should be multi in given options!");if(t.type!=="undirected")throw new te('UndirectedGraph.from: inconsistent "'+t.type+'" type in given options!');super(t)}},qn=class extends De{constructor(n){let t=ze({multi:!0},n);if("multi"in t&&t.multi!==!0)throw new te("MultiGraph.from: inconsistent indication that the graph should be simple in given options!");super(t)}},jn=class extends De{constructor(n){let t=ze({type:"directed",multi:!0},n);if("multi"in t&&t.multi!==!0)throw new te("MultiDirectedGraph.from: inconsistent indication that the graph should be simple in given options!");if(t.type!=="directed")throw new te('MultiDirectedGraph.from: inconsistent "'+t.type+'" type in given options!');super(t)}},Xn=class extends De{constructor(n){let t=ze({type:"undirected",multi:!0},n);if("multi"in t&&t.multi!==!0)throw new te("MultiUndirectedGraph.from: inconsistent indication that the graph should be simple in given options!");if(t.type!=="undirected")throw new te('MultiUndirectedGraph.from: inconsistent "'+t.type+'" type in given options!');super(t)}};function Xt(a){a.from=function(n,t){let e=ze({},n.options,t),r=new a(e);return r.import(n),r}}Xt(De);Xt($n);Xt(Vn);Xt(qn);Xt(jn);Xt(Xn);De.Graph=De;De.DirectedGraph=$n;De.UndirectedGraph=Vn;De.MultiGraph=qn;De.MultiDirectedGraph=jn;De.MultiUndirectedGraph=Xn;De.InvalidArgumentsGraphError=te;De.NotFoundGraphError=X;De.UsageGraphError=se;function Qn(a,n){(n==null||n>a.length)&&(n=a.length);for(var t=0,e=Array(n);t<n;t++)e[t]=a[t];return e}function ea(a,n){if(a){if(typeof a=="string")return Qn(a,n);var t={}.toString.call(a).slice(8,-1);return t==="Object"&&a.constructor&&(t=a.constructor.name),t==="Map"||t==="Set"?Array.from(a):t==="Arguments"||/^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(t)?Qn(a,n):void 0}}function pd(a,n){var t=a==null?null:typeof Symbol<"u"&&a[Symbol.iterator]||a["@@iterator"];if(Array.isArray(a)&&(t==null||t===(typeof Symbol<"u"&&[][Symbol.iterator])||t===[]["@@iterator"]))return a;if(t!=null){var e,r,i,o,s=[],l=!0,d=!1;try{if(i=(t=t.call(a)).next,n===0){if(Object(t)!==t)return;l=!1}else for(;!(l=(e=i.call(t)).done)&&(s.push(e.value),s.length!==n);l=!0);}catch(u){d=!0,r=u}finally{try{if(!l&&t.return!=null&&(o=t.return(),Object(o)!==o))return}finally{if(d)throw r}}return s}}function vd(){throw new TypeError(`Invalid attempt to destructure non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function Se(a,n){return pd(a,n)||ea(a,n)||vd()}function V(a,n){var t=typeof Symbol<"u"&&a[Symbol.iterator]||a["@@iterator"];if(!t){if(Array.isArray(a)||(t=ea(a))||n&&a&&typeof a.length=="number"){t&&(a=t);var e=0,r=function(){};return{s:r,n:function(){return e>=a.length?{done:!0}:{done:!1,value:a[e++]}},e:function(l){throw l},f:r}}throw new TypeError(`Invalid attempt to iterate non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}var i,o=!0,s=!1;return{s:function(){t=t.call(a)},n:function(){var l=t.next();return o=l.done,l},e:function(l){s=!0,i=l},f:function(){try{if(!o&&t.return!=null){var l=t.return();if(Object(l)!==l)throw TypeError("iterator result is not an object")}}finally{if(s)throw i}}}}function qa(a,n){return n||(n=a.slice(0)),Object.freeze(Object.defineProperties(a,{raw:{value:Object.freeze(n)}}))}function Je(){return Float32Array.of(1,0,0,0,1,0,0,0,1)}function Kn(a,n,t){return a[0]=n,a[4]=typeof t=="number"?t:n,a}function Ti(a,n){var t=Math.sin(n),e=Math.cos(n);return a[0]=e,a[1]=t,a[3]=-t,a[4]=e,a}function Si(a,n,t){return a[6]=n,a[7]=t,a}function vt(a,n){var t=a[0],e=a[1],r=a[2],i=a[3],o=a[4],s=a[5],l=a[6],d=a[7],u=a[8],c=n[0],f=n[1],h=n[2],v=n[3],g=n[4],m=n[5],p=n[6],y=n[7],x=n[8];return a[0]=c*t+f*i+h*l,a[1]=c*e+f*o+h*d,a[2]=c*r+f*s+h*u,a[3]=v*t+g*i+m*l,a[4]=v*e+g*o+m*d,a[5]=v*r+g*s+m*u,a[6]=p*t+y*i+x*l,a[7]=p*e+y*o+x*d,a[8]=p*r+y*s+x*u,a}function ja(a,n){var t=Math.cos(n),e=Math.sin(n);return{x:t*a.x+e*a.y,y:-e*a.x+t*a.y}}function Kt(a,n){var t=arguments.length>2&&arguments[2]!==void 0?arguments[2]:1,e=a[0],r=a[1],i=a[3],o=a[4],s=a[6],l=a[7],d=n.x,u=n.y;return{x:d*e+u*i+s*t,y:d*r+u*o+l*t}}function md(a,n){var t=a.height/a.width,e=n.height/n.width;return t<1&&e>1||t>1&&e<1?1:Math.min(Math.max(e,1/e),Math.max(1/t,t))}function yt(a,n,t,e,r){var i=a.angle,o=a.ratio,s=a.x,l=a.y,d=n.width,u=n.height,c=Je(),f=Math.min(d,u)-2*e,h=md(n,t);return r?(vt(c,Si(Je(),s,l)),vt(c,Kn(Je(),o)),vt(c,Ti(Je(),i)),vt(c,Kn(Je(),d/f/2/h,u/f/2/h))):(vt(c,Kn(Je(),2*(f/d)*h,2*(f/u)*h)),vt(c,Ti(Je(),-i)),vt(c,Kn(Je(),1/o)),vt(c,Si(Je(),-s,-l))),c}function Di(a,n,t){var e=Kt(a,{x:Math.cos(n.angle),y:Math.sin(n.angle)},0),r=e.x,i=e.y;return 1/Math.sqrt(Math.pow(r,2)+Math.pow(i,2))/t.width}function Xa(a,n,t,e,r){var i=Math.floor(n/r*e),o=Math.floor(a.drawingBufferHeight/r-t/r*e);return[i,o]}var Ei,wi,Ai,Sn={black:"#000000",silver:"#C0C0C0",gray:"#808080",grey:"#808080",white:"#FFFFFF",maroon:"#800000",red:"#FF0000",purple:"#800080",fuchsia:"#FF00FF",green:"#008000",lime:"#00FF00",olive:"#808000",yellow:"#FFFF00",navy:"#000080",blue:"#0000FF",teal:"#008080",aqua:"#00FFFF",darkblue:"#00008B",mediumblue:"#0000CD",darkgreen:"#006400",darkcyan:"#008B8B",deepskyblue:"#00BFFF",darkturquoise:"#00CED1",mediumspringgreen:"#00FA9A",springgreen:"#00FF7F",cyan:"#00FFFF",midnightblue:"#191970",dodgerblue:"#1E90FF",lightseagreen:"#20B2AA",forestgreen:"#228B22",seagreen:"#2E8B57",darkslategray:"#2F4F4F",darkslategrey:"#2F4F4F",limegreen:"#32CD32",mediumseagreen:"#3CB371",turquoise:"#40E0D0",royalblue:"#4169E1",steelblue:"#4682B4",darkslateblue:"#483D8B",mediumturquoise:"#48D1CC",indigo:"#4B0082",darkolivegreen:"#556B2F",cadetblue:"#5F9EA0",cornflowerblue:"#6495ED",rebeccapurple:"#663399",mediumaquamarine:"#66CDAA",dimgray:"#696969",dimgrey:"#696969",slateblue:"#6A5ACD",olivedrab:"#6B8E23",slategray:"#708090",slategrey:"#708090",lightslategray:"#778899",lightslategrey:"#778899",mediumslateblue:"#7B68EE",lawngreen:"#7CFC00",chartreuse:"#7FFF00",aquamarine:"#7FFFD4",skyblue:"#87CEEB",lightskyblue:"#87CEFA",blueviolet:"#8A2BE2",darkred:"#8B0000",darkmagenta:"#8B008B",saddlebrown:"#8B4513",darkseagreen:"#8FBC8F",lightgreen:"#90EE90",mediumpurple:"#9370DB",darkviolet:"#9400D3",palegreen:"#98FB98",darkorchid:"#9932CC",yellowgreen:"#9ACD32",sienna:"#A0522D",brown:"#A52A2A",darkgray:"#A9A9A9",darkgrey:"#A9A9A9",lightblue:"#ADD8E6",greenyellow:"#ADFF2F",paleturquoise:"#AFEEEE",lightsteelblue:"#B0C4DE",powderblue:"#B0E0E6",firebrick:"#B22222",darkgoldenrod:"#B8860B",mediumorchid:"#BA55D3",rosybrown:"#BC8F8F",darkkhaki:"#BDB76B",mediumvioletred:"#C71585",indianred:"#CD5C5C",peru:"#CD853F",chocolate:"#D2691E",tan:"#D2B48C",lightgray:"#D3D3D3",lightgrey:"#D3D3D3",thistle:"#D8BFD8",orchid:"#DA70D6",goldenrod:"#DAA520",palevioletred:"#DB7093",crimson:"#DC143C",gainsboro:"#DCDCDC",plum:"#DDA0DD",burlywood:"#DEB887",lightcyan:"#E0FFFF",lavender:"#E6E6FA",darksalmon:"#E9967A",violet:"#EE82EE",palegoldenrod:"#EEE8AA",lightcoral:"#F08080",khaki:"#F0E68C",aliceblue:"#F0F8FF",honeydew:"#F0FFF0",azure:"#F0FFFF",sandybrown:"#F4A460",wheat:"#F5DEB3",beige:"#F5F5DC",whitesmoke:"#F5F5F5",mintcream:"#F5FFFA",ghostwhite:"#F8F8FF",salmon:"#FA8072",antiquewhite:"#FAEBD7",linen:"#FAF0E6",lightgoldenrodyellow:"#FAFAD2",oldlace:"#FDF5E6",magenta:"#FF00FF",deeppink:"#FF1493",orangered:"#FF4500",tomato:"#FF6347",hotpink:"#FF69B4",coral:"#FF7F50",darkorange:"#FF8C00",lightsalmon:"#FFA07A",orange:"#FFA500",lightpink:"#FFB6C1",pink:"#FFC0CB",gold:"#FFD700",peachpuff:"#FFDAB9",navajowhite:"#FFDEAD",moccasin:"#FFE4B5",bisque:"#FFE4C4",mistyrose:"#FFE4E1",blanchedalmond:"#FFEBCD",papayawhip:"#FFEFD5",lavenderblush:"#FFF0F5",seashell:"#FFF5EE",cornsilk:"#FFF8DC",lemonchiffon:"#FFFACD",floralwhite:"#FFFAF0",snow:"#FFFAFA",lightyellow:"#FFFFE0",ivory:"#FFFFF0"},Ri=new Int8Array(4),Zn=new Int32Array(Ri.buffer,0,1),Ci=new Float32Array(Ri.buffer,0,1),yd=/^\s*rgba?\s*\(/i,mt=String.raw(Ei||(Ei=qa(["[+-]?(?:[0-9]+(?:.[0-9]+)?|.[0-9]+)%?"],["[+-]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)%?"]))),bd=new RegExp(String.raw(wi||(wi=qa(["^s*rgba?(s*(",")s*,s*(",")s*,s*(",")(?:s*,s*(","))?s*)s*$"],["^\\s*rgba?\\(\\s*(",")\\s*,\\s*(",")\\s*,\\s*(",")(?:\\s*,\\s*(","))?\\s*\\)\\s*$"])),mt,mt,mt,mt),"i"),xd=new RegExp(String.raw(Ai||(Ai=qa(["^s*rgba?(s*(",")s+(",")s+(",")(?:s*/s*(","))?s*)s*$"],["^\\s*rgba?\\(\\s*(",")\\s+(",")\\s+(",")(?:\\s*/\\s*(","))?\\s*\\)\\s*$"])),mt,mt,mt,mt),"i");function Jn(a,n,t){return Math.min(t,Math.max(n,a))}function Va(a){return a.endsWith("%")?Math.round(Jn(parseFloat(a),0,100)/100*255):Math.round(Jn(parseFloat(a),0,255))}function _d(a){return a.endsWith("%")?Jn(parseFloat(a),0,100)/100:Jn(parseFloat(a),0,1)}function ta(a){var n=0,t=0,e=0,r=1,i=a.toLowerCase();if(i==="transparent")return{r:0,g:0,b:0,a:0};if(i in Sn)return ta(Sn[i]);if(a[0]==="#")a.length===4||a.length===5?(n=parseInt(a.charAt(1)+a.charAt(1),16),t=parseInt(a.charAt(2)+a.charAt(2),16),e=parseInt(a.charAt(3)+a.charAt(3),16),a.length===5&&(r=parseInt(a.charAt(4)+a.charAt(4),16)/255)):(n=parseInt(a.charAt(1)+a.charAt(2),16),t=parseInt(a.charAt(3)+a.charAt(4),16),e=parseInt(a.charAt(5)+a.charAt(6),16)),a.length===9&&(r=parseInt(a.charAt(7)+a.charAt(8),16)/255);else if(yd.test(a)){var o=a.match(bd)||a.match(xd);o&&(n=Va(o[1]),t=Va(o[2]),e=Va(o[3]),o[4]&&(r=_d(o[4])))}return{r:n,g:t,b:e,a:r}}function ki(a){var n=arguments.length>1&&arguments[1]!==void 0?arguments[1]:!1,t=ta(a),e=t.r,r=t.g,i=t.b,o=t.a;return n?[e/255*o,r/255*o,i/255*o,o]:[e/255,r/255,i/255,o]}var Yt={};for(Tn in Sn)Yt[Tn]=et(Sn[Tn]),Yt[Sn[Tn]]=Yt[Tn];var Tn;function Td(a,n,t,e,r){return Zn[0]=e<<24|t<<16|n<<8|a,r&&(Zn[0]=Zn[0]&4278190079),Ci[0]}function et(a){if(a=a.toLowerCase(),typeof Yt[a]<"u")return Yt[a];var n=ta(a),t=n.r,e=n.g,r=n.b,i=n.a;i=i*255|0;var o=Td(t,e,r,i,!0);return Yt[a]=o,o}function bt(a,n){Ci[0]=et(a);var t=Zn[0];n&&(t=t|16777216);var e=t&255,r=t>>8&255,i=t>>16&255,o=t>>24&255;return[e,r,i,o]}function Zt(a){var n=a>>>8&255,t=a>>>16&255,e=a>>>24&255,r=a&255;return(r<<24|e<<16|t<<8|n)>>>0}function Ya(a,n,t,e){return(t<<24|n<<16|a<<8|e)>>>0}function Li(a,n,t,e,r,i){var o=Xa(a,t,e,r,i),s=Se(o,2),l=s[0],d=s[1],u=new Uint8Array(4);a.bindFramebuffer(a.FRAMEBUFFER,n),a.readPixels(l,d,1,1,a.RGBA,a.UNSIGNED_BYTE,u);var c=Se(u,4),f=c[0],h=c[1],v=c[2],g=c[3];return[f,h,v,g]}function Pi(a){var n=ta(a),t=n.r,e=n.g,r=n.b,i=n.a,o=(t/255).toFixed(6),s=(e/255).toFixed(6),l=(r/255).toFixed(6),d=i.toFixed(6);return"vec4(".concat(o,", ").concat(s,", ").concat(l,", ").concat(d,")")}function Ni(a,n){if(typeof a!="object"&&typeof a!="function"||!a)return a;for(var t,e,r=Ni.call,i=typeof Symbol<"u"&&(t=a[Symbol.toPrimitive])!=null,o=i?1:2;o--;)if((i||typeof(t=n==="string"==!o?a.valueOf:a.toString)=="function")&&(typeof(e=i?r.call(t,a,n||"default"):r.call(t,a))!="object"&&typeof e!="function"||!e))return e;throw new TypeError(i?"@@toPrimitive must return a primitive value.":"Cannot convert object to primitive value")}function Mi(a){var n=Ni(a,"string");return typeof n=="symbol"?n:n+""}function E(a,n,t){return(n=Mi(n))in a?Object.defineProperty(a,n,{value:t,enumerable:!0,configurable:!0,writable:!0}):a[n]=t,a}function Fi(a,n){var t=Object.keys(a);if(Object.getOwnPropertySymbols){var e=Object.getOwnPropertySymbols(a);n&&(e=e.filter(function(r){return Object.getOwnPropertyDescriptor(a,r).enumerable})),t.push.apply(t,e)}return t}function q(a){for(var n=1;n<arguments.length;n++){var t=arguments[n]!=null?arguments[n]:{};n%2?Fi(Object(t),!0).forEach(function(e){E(a,e,t[e])}):Object.getOwnPropertyDescriptors?Object.defineProperties(a,Object.getOwnPropertyDescriptors(t)):Fi(Object(t)).forEach(function(e){Object.defineProperty(a,e,Object.getOwnPropertyDescriptor(t,e))})}return a}function Sd(a){var n=typeof Symbol<"u"&&a[Symbol.iterator]||a["@@iterator"];if(Array.isArray(a)&&(n==null||n===(typeof Symbol<"u"&&[][Symbol.iterator])||n===[]["@@iterator"]))return a;if(n!=null){for(var t,e=[],r=n.call(a);!(t=r.next()).done;)e.push(t.value);return e}}function Ed(){throw new TypeError(`Invalid attempt to spread non-iterable instance.
In order to be iterable, non-array objects must have a [Symbol.iterator]() method.`)}function re(a){var n=Sd(a);return n===a?Qn(a):n||ea(a)||Ed()}function ye(a,n){if(!(a instanceof n))throw new TypeError("Cannot call a class as a function")}function Ii(a,n){for(var t=0;t<n.length;t++){var e=n[t];e.enumerable=e.enumerable||!1,e.configurable=!0,"value"in e&&(e.writable=!0),Object.defineProperty(a,Mi(e.key),e)}}function be(a,n,t){return n&&Ii(a.prototype,n),t&&Ii(a,t),Object.defineProperty(a,"prototype",{writable:!1}),a}function Lt(a){return Lt=Object.setPrototypeOf?Object.getPrototypeOf.bind():function(n){return n.__proto__||Object.getPrototypeOf(n)},Lt(a)}function Gi(){try{var a=!Boolean.prototype.valueOf.call(Reflect.construct(Boolean,[],function(){}))}catch{}return(Gi=function(){return!!a})()}function wd(a){if(a===void 0)throw new ReferenceError("this hasn't been initialised - super() hasn't been called");return a}function Ad(a,n){if(n&&(typeof n=="object"||typeof n=="function"))return n;if(n!==void 0)throw new TypeError("Derived constructors may only return object or undefined");return wd(a)}function Fe(a,n,t){return n=Lt(n),Ad(a,Gi()?Reflect.construct(n,t||[],Lt(a).constructor):n.apply(a,t))}function Ka(a,n){return Ka=Object.setPrototypeOf?Object.setPrototypeOf.bind():function(t,e){return t.__proto__=e,t},Ka(a,n)}function Ie(a,n){if(typeof n!="function"&&n!==null)throw new TypeError("Super expression must either be null or a function");a.prototype=Object.create(n&&n.prototype,{constructor:{value:a,writable:!0,configurable:!0}}),Object.defineProperty(a,"prototype",{writable:!1}),n&&Ka(a,n)}function _e(a){"@babel/helpers - typeof";return _e=typeof Symbol=="function"&&typeof Symbol.iterator=="symbol"?function(n){return typeof n}:function(n){return n&&typeof Symbol=="function"&&n.constructor===Symbol&&n!==Symbol.prototype?"symbol":typeof n},_e(a)}function gt(a){return _e(a)==="object"&&a!==null&&"attribute"in a}function zi(){var a=`
float sdf_circle(vec2 uv, float size) {
  return length(uv) - size;
}
`;return{name:"circle",glsl:a,uniforms:[]}}function Bi(a){var n,t=WebGL2RenderingContext,e=t.UNSIGNED_BYTE,r=(n=a?.color)!==null&&n!==void 0?n:{attribute:"color"};if(!gt(r)){var i=r,o=`
vec4 layer_fill() {
  return `.concat(Pi(i),`;
}
`);return{name:"fill",uniforms:[],attributes:[],glsl:o}}var s=r.attribute,l=`
vec4 layer_fill(vec4 v_fillColor) {
  return v_fillColor;
}
`;return{name:"fill",uniforms:[],attributes:[{name:"fillColor",size:4,type:e,normalized:!0,source:s}],glsl:l}}function Dd(a,n){if(typeof a=="string"){var t=ki(a).map(function(d){return d.toFixed(6)}),e=Se(t,4),r=e[0],i=e[1],o=e[2],s=e[3];return{glsl:"vec4(".concat(r,", ").concat(i,", ").concat(o,", ").concat(s,")"),attributes:[],needsNodeColors:!1}}if("node"in a&&a.node)return{glsl:a.node==="source"?"v_sourceColor":"v_targetColor",attributes:[],needsNodeColors:!0};var l=a;return{glsl:"v_".concat(n),attributes:[{name:"a_".concat(n),size:4,type:WebGL2RenderingContext.UNSIGNED_BYTE,normalized:!0,source:l.attribute,defaultValue:l.default}],needsNodeColors:!1}}function Pt(a){var n=a?.color;if(n===void 0){var t=`
// Plain solid color layer
vec4 layer_plain(EdgeContext ctx) {
  return v_color;
}
`;return{name:"plain",glsl:t,uniforms:[],attributes:[]}}var e=Dd(n,"plainColor"),r=`
// Plain solid color layer
vec4 layer_plain(EdgeContext ctx) {
  return `.concat(e.glsl,`;
}
`);return{name:"plain",glsl:r,uniforms:[],attributes:e.attributes,needsNodeColors:e.needsNodeColors}}function Wi(){var a=`
// Position at parameter t ∈ [0, 1]
vec2 path_straight_position(float t, vec2 source, vec2 target) {
  return mix(source, target, t);
}

// Total length of the path (analytical - more efficient than sampling)
float path_straight_length(vec2 source, vec2 target) {
  return length(target - source);
}
`;return{name:"straight",segments:1,minBodyLengthRatio:0,linearParameterization:!0,glsl:a,uniforms:[],attributes:[]}}function Oi(a){var n=a??{},t=n.segments,e=t===void 0?32:t,r=`
const float LOOP_PI = 3.141592653589793;

float loopWorldRadius() {
  float nodeWorldRadius = v_sourceNodeSize * u_correctionRatio / u_sizeRatio;
  return max(v_loopRadius * nodeWorldRadius, 0.001);
}

// Cubic Bézier with P0 = P3 = source.
// Control points extend outward orthogonal to the node surface at exit/entry angles.
vec2 path_loop_position(float t, vec2 source, vec2 target) {
  float R = loopWorldRadius();
  float angle = v_loopAngle + (v_loopFixedOrientation > 0.5 ? u_cameraAngle : 0.0);
  float halfSpread = v_loopSpread * 0.5;

  float exitAngle = angle - halfSpread;
  float entryAngle = angle + halfSpread;

  // Control point distance: at t=0.5 the Bézier reaches 0.75 * cpDist * cos(halfSpread)
  // from source. Solve for cpDist so the loop tip reaches exactly R.
  float cpDist = R / (0.75 * cos(halfSpread));

  vec2 cp1 = source + cpDist * vec2(cos(exitAngle), sin(exitAngle));
  vec2 cp2 = source + cpDist * vec2(cos(entryAngle), sin(entryAngle));

  float u = 1.0 - t;
  vec2 d1 = cp1 - source;
  vec2 d2 = cp2 - source;
  return source + 3.0 * t * u * (u * d1 + t * d2);
}

// Approximate arc length via chord sampling
float path_loop_length(vec2 source, vec2 target) {
  float len = 0.0;
  vec2 prev = path_loop_position(0.0, source, target);
  const int STEPS = 16;
  for (int i = 1; i <= STEPS; i++) {
    float t = float(i) / float(STEPS);
    vec2 cur = path_loop_position(t, source, target);
    len += length(cur - prev);
    prev = cur;
  }
  return len;
}
`;return{name:"loop",segments:e,glsl:r,needsNodeSize:!0,uniforms:[],attributes:[{name:"loopRadius",size:1,type:WebGL2RenderingContext.FLOAT},{name:"loopAngle",size:1,type:WebGL2RenderingContext.FLOAT},{name:"loopSpread",size:1,type:WebGL2RenderingContext.FLOAT},{name:"loopFixedOrientation",size:1,type:WebGL2RenderingContext.FLOAT}],variables:{loopRadius:{type:"number",default:4},loopAngle:{type:"number",default:Math.PI/4},loopSpread:{type:"number",default:80*Math.PI/180},loopFixedOrientation:{type:"number",default:0}},spread:{variable:"loopRadius",compute:function(o){return o+4}}}}var Yi=Ht(yn());function Ui(a){return _e(a)==="object"&&"glsl"in a&&!("attributes"in a)}function Hi(a){return _e(a)==="object"&&"glsl"in a&&!("attributes"in a)}var En={shapes:[zi()],variables:{},layers:[Bi()],label:{},backdrop:{},labelAttachments:{}},Qt={paths:[Wi(),Oi()],extremities:[],variables:{},layers:[Pt()],defaultHead:"none",defaultTail:"none",label:{}},na=["nodes","topNodes"],aa=["edges","topEdges"],ra=[].concat(aa,na),$i={nodes:En,edges:Qt,depthLayers:re(ra)};var Rd=function(n){return n},Cd=function(n){return n*n},kd=function(n){return n*(2-n)},Ld=function(n){return(n*=2)<1?.5*n*n:-.5*(--n*(n-2)-1)},Pd=function(n){return n*n*n},Fd=function(n){return--n*n*n+1},Id=function(n){return(n*=2)<1?.5*n*n*n:.5*((n-=2)*n*n+2)},Nd=function(n){return n===0?0:Math.pow(2,10*(n-1))},Md=function(n){return n===1?1:1-Math.pow(2,-10*n)},Gd=function(n){return n===0?0:n===1?1:n<.5?Math.pow(2,10*(2*n-1))/2:(2-Math.pow(2,-10*(2*n-1)))/2},Za={linear:Rd,quadraticIn:Cd,quadraticOut:kd,quadraticInOut:Ld,cubicIn:Pd,cubicOut:Fd,cubicInOut:Id,exponentialIn:Nd,exponentialOut:Md,exponentialInOut:Gd};function ia(a){return a?typeof a=="function"?a:Za[a]:Za.linear}function er(a){return _e(a)==="object"&&a!==null&&"attribute"in a}function Ki(a){return typeof a=="function"}function Zi(a){return _e(a)==="object"&&a!==null&&"when"in a&&typeof a.when=="function"&&"then"in a}function Qi(a){return _e(a)==="object"&&a!==null&&"whenState"in a&&"then"in a}function Ji(a){return _e(a)==="object"&&a!==null&&"whenData"in a&&"then"in a}var zd={isHovered:!1,isLabelHovered:!1,isHidden:!1,isHighlighted:!1,isDragged:!1},Bd={isHovered:!1,isLabelHovered:!1,isHidden:!1,isHighlighted:!1,parallelIndex:0,parallelCount:1},Wd={isIdle:!0,isPanning:!1,isZooming:!1,isDragging:!1,hasHovered:!1,hasHighlighted:!1};function tr(a){return q(q({},zd),a)}function nr(a){return q(q({},Bd),a)}function ar(a){return q(q({},Wd),a)}var Od={x:{attribute:"x"},y:{attribute:"y"},size:{whenState:"isHovered",then:{attribute:"size",defaultValue:12},else:{attribute:"size",defaultValue:10}},color:{attribute:"color",defaultValue:"#666"},label:{attribute:"label"},visibility:{whenState:"isHidden",then:"hidden",else:"visible"},labelVisibility:{whenState:"isHovered",then:"visible",else:"auto"},backdropVisibility:{whenState:"isHovered",then:"visible",else:"hidden"},backdropColor:"#ffffff",backdropShadowColor:"rgba(0, 0, 0, 0.5)",backdropShadowBlur:12,backdropPadding:6},Ud={size:{attribute:"size",defaultValue:1},color:{attribute:"color",defaultValue:"#ccc"},label:{attribute:"label"},visibility:{whenState:"isHidden",then:"hidden",else:"visible"}};var rr={nodes:q(q({},Od),{},{depth:{whenState:"isHovered",then:"topNodes",else:"nodes"}}),edges:q(q({},Ud),{},{depth:{whenState:["isHighlighted","isHovered"],then:"topEdges",else:"edges"}})};function eo(a){return"min"in a||"max"in a||"minValue"in a||"maxValue"in a||"easing"in a}function to(a){return"dict"in a}function ir(a){if(typeof a=="string")return function(t){return t[a]===!0};if(Array.isArray(a))return function(t){return a.every(function(e){return t[e]===!0})};if(_e(a)==="object"&&a!==null){var n=Object.entries(a);return function(t){return n.every(function(e){var r=Se(e,2),i=r[0],o=r[1];return t[i]===o})}}return function(){return!1}}function no(a){if(typeof a=="string")return function(t){return!!t[a]};if(Array.isArray(a))return function(t){return a.every(function(e){return!!t[e]})};if(_e(a)==="object"&&a!==null){var n=Object.entries(a);return function(t){return n.every(function(e){var r=Se(e,2),i=r[0],o=r[1];return t[i]===o})}}return function(){return!1}}function ao(a,n){return ir(a)(n)}function Hd(a){var n,t,e=a.attribute,r=a.defaultValue,i=a.minValue,o=a.maxValue,s=a.min!==void 0||a.max!==void 0,l=ia(a.easing),d=a.min,u=(n=a.min)!==null&&n!==void 0?n:0,c=(t=a.max)!==null&&t!==void 0?t:1;return function(f,h,v,g,m){var p=f[e];if(p===void 0)return r??m;var y=Number(p);if(isNaN(y))return r??m;if(!s)return y;var x=i??y,S=o??y;if(S===x)return d??y;var _=Math.max(0,Math.min(1,(y-x)/(S-x)));return u+l(_)*(c-u)}}function $d(a){if(to(a)){var n=a.attribute,t=a.dict,e=a.defaultValue;return function(s,l,d,u,c){var f,h=s[n];if(h===void 0)return e??c;var v=String(h);return(f=v in t?t[v]:e)!==null&&f!==void 0?f:c}}if(eo(a))return Hd(a);var r=a,i=r.attribute,o=r.defaultValue;return function(s,l,d,u,c){var f,h=s[i];return(f=h===void 0?o:h)!==null&&f!==void 0?f:c}}function Ft(a){if(a==null)return function(c,f,h,v,g){return g};if(_e(a)!=="object"&&typeof a!="function")return function(){return a};if(Zi(a)){var n=a.when,t=Ft(a.then),e=Ft(a.else);return function(c,f,h,v,g){return(n(c,f,h,v)?t:e)(c,f,h,v,g)}}if(Qi(a)){var r=ir(a.whenState),i=Ft(a.then),o=Ft(a.else);return function(c,f,h,v,g){return(r(f)?i:o)(c,f,h,v,g)}}if(Ji(a)){var s=no(a.whenData),l=Ft(a.then),d=Ft(a.else);return function(c,f,h,v,g){return(s(c)?l:d)(c,f,h,v,g)}}if(Ki(a)){var u=a;return function(c,f,h,v,g){var m;return(m=u(c,f,h,v))!==null&&m!==void 0?m:g}}return er(a)?$d(a):function(){return a}}function rt(a){if(a==null)return"static";if(Zi(a))return"graph-state";if(Qi(a)){var n=rt(a.then),t=a.else!==void 0?rt(a.else):"static";return tt("item-state",tt(n,t))}if(Ji(a)){var e=rt(a.then),r=a.else!==void 0?rt(a.else):"static";return tt(e,r)}return Ki(a)?"graph-state":(er(a),"static")}function tt(a,n){return a==="graph-state"||n==="graph-state"?"graph-state":a==="item-state"||n==="item-state"?"item-state":"static"}function la(a){var n=a?Array.isArray(a)?a:[a]:[],t="static",e=null,r=null,i=!0,o=function(N){return!!N&&_e(N)==="object"&&("x"in N||"y"in N)},s=V(n),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;if("cases"in d&&Object.values(d.cases).some(o)&&(i=!1),"then"in d&&(o(d.then)||o(d.else))&&(i=!1),"matchData"in d&&"cases"in d)for(var u=d.cases,c=0,f=Object.values(u);c<f.length;c++)for(var h=f[c],v=0,g=Object.values(h);v<g.length;v++){var m=g[v];t=tt(t,rt(m))}else if("matchState"in d&&"cases"in d){t=tt(t,"item-state");for(var p=d.cases,y=0,x=Object.values(p);y<x.length;y++)for(var S=x[y],_=0,T=Object.values(S);_<T.length;_++){var C=T[_];t=tt(t,rt(C))}}else if("when"in d&&"then"in d)t="graph-state";else if("whenState"in d){t=tt(t,"item-state");var D=d.then;if(D&&_e(D)==="object")for(var P=0,k=Object.values(D);P<k.length;P++){var I=k[P];t=tt(t,rt(I))}var L=d.else;if(L&&_e(L)==="object")for(var G=0,A=Object.values(L);G<A.length;G++){var R=A[G];t=tt(t,rt(R))}}else if("whenData"in d){var z=d.then;if(z&&_e(z)==="object")for(var B=0,M=Object.values(z);B<M.length;B++){var W=M[B];t=tt(t,rt(W))}var H=d.else;if(H&&_e(H)==="object")for(var Y=0,ee=Object.values(H);Y<ee.length;Y++){var he=ee[Y];t=tt(t,rt(he))}}else for(var J=0,ue=Object.entries(d);J<ue.length;J++){var Re=Se(ue[J],2),le=Re[0],Ne=Re[1];if(!or.has(le))if(t=tt(t,rt(Ne)),(le==="x"||le==="y")&&er(Ne)){var b=Ne.attribute,We=le==="x"?e:r;(eo(Ne)||to(Ne)||We&&We!==b)&&(i=!1),le==="x"&&!e&&(e=b),le==="y"&&!r&&(r=b)}else(le==="x"||le==="y")&&(i=!1)}}}catch(Oe){s.e(Oe)}finally{s.f()}return{dependency:t,xAttribute:e,yAttribute:r,positionsFromAttributes:i&&!!e&&!!r}}var st={size:10,color:"#666",opacity:1,shape:"circle",rotationAlignment:"viewport",labelRotationAlignment:"viewport",visibility:"visible",depth:"nodes",zIndex:0,label:"",labelColor:"#000",labelSize:12,labelFont:"sans-serif",labelVisibility:"auto",labelPosition:"right",labelAngle:0,labelDepth:"nodes",backdropVisibility:"hidden",backdropColor:"transparent",backdropShadowColor:"transparent",backdropShadowBlur:0,backdropPadding:0,backdropBorderColor:"transparent",backdropBorderWidth:0,backdropCornerRadius:0,backdropLabelPadding:-1,backdropArea:"both",labelAttachment:null,labelAttachmentPlacement:"below"},da=12,oa={size:1,color:"#ccc",opacity:1,path:"straight",selfLoopPath:"loop",parallelSpread:.25,tail:"none",head:"none",visibility:"visible",depth:"edges",zIndex:0,label:"",labelColor:"#666",labelSize:da,labelVisibility:"auto",labelDepth:"edges"},or=new Set(["when","whenState","whenData","then","else"]),Vi=Object.keys(st),Vd=Object.values(st),qi=Object.keys(oa),qd=Object.values(oa),ji=Symbol("not constant");function sa(a,n){var t=[],e=[],r=[];for(var i in a)if(!or.has(i)){var o=a[i];t.push(i),e.push(Ft(o));var s=o!=null&&_e(o)!=="object"&&typeof o!="function";r.push(s?o:ji)}var l="depth"in a&&!("labelDepth"in a),d=t.length;return function(u,c,f,h,v){for(var g=0;g<d;g++){var m,p=t[g],y=r[g];u[p]=y!==ji?y:e[g](c,f,h,v,(m=u[p])!==null&&m!==void 0?m:n[p])}l&&(u.labelDepth=u.depth)}}function Xi(a,n){var t=new Map;for(var e in a)t.set(e,sa(a[e],n));return t}function Qa(a,n,t){var e=sa(a.then,n),r=a.else?sa(a.else,n):null;return function(i,o,s,l,d){t(o,s,l,d)?e(i,o,s,l,d):r?.(i,o,s,l,d)}}function jd(a,n){if("matchData"in a&&"cases"in a){var t=a.matchData,e=Xi(a.cases,n);return function(d,u,c,f,h){var v,g;return(v=e.get(String((g=u[t])!==null&&g!==void 0?g:"")))===null||v===void 0?void 0:v(d,u,c,f,h)}}if("matchState"in a&&"cases"in a){var r=a.matchState,i=Xi(a.cases,n);return function(d,u,c,f,h){var v,g;return(v=i.get(String((g=c[r])!==null&&g!==void 0?g:"")))===null||v===void 0?void 0:v(d,u,c,f,h)}}if("when"in a&&"then"in a){var o=a.when;return Qa(a,n,o)}if("whenState"in a&&"then"in a){var s=ir(a.whenState);return Qa(a,n,function(d,u){return s(u)})}if("whenData"in a&&"then"in a){var l=no(a.whenData);return Qa(a,n,function(d){return l(d)})}return sa(a,n)}function ro(a,n){var t=(Array.isArray(a)?a:[a]).map(function(r){return jd(r,n)}),e=t.length;return function(r,i,o,s,l){for(var d=0;d<e;d++)t[d](r,i,o,s,l)}}function io(a){var n=a?ro(a,st):null;return function(t,e,r,i,o){var s;if(o){s=o;for(var l=0,d=Vi.length;l<d;l++)s[Vi[l]]=Vd[l]}else s=q({},st);if(s.x=void 0,s.y=void 0,s.labelBackgroundColor=void 0,s.labelBackgroundPadding=void 0,s.labelCursor=void 0,!n){var u,c,f,h,v;return s.x=(u=t.x)!==null&&u!==void 0?u:0,s.y=(c=t.y)!==null&&c!==void 0?c:0,s.size=(f=t.size)!==null&&f!==void 0?f:10,s.color=(h=t.color)!==null&&h!==void 0?h:"#666",s.label=(v=t.label)!==null&&v!==void 0?v:"",s}return n(s,t,e,r,i),s}}function oo(a){var n=a?ro(a,oa):null;return function(t,e,r,i,o){var s;if(o){s=o;for(var l=0,d=qi.length;l<d;l++)s[qi[l]]=qd[l]}else s=q({},oa);if(!n){var u,c,f;return s.size=(u=t.size)!==null&&u!==void 0?u:1,s.color=(c=t.color)!==null&&c!==void 0?c:"#ccc",s.label=(f=t.label)!==null&&f!==void 0?f:"",s}return n(s,t,e,r,i),typeof s.labelPosition=="number"&&(s.labelPosition=void 0),s}}function Xd(a,n,t){var e,r;if(a==null)return t;if(typeof a=="function")return(e=a(n))!==null&&e!==void 0?e:t;if(_e(a)==="object"&&"when"in a){var i,o=a,s=o.when(n),l=s?o.then:o.else;return l===void 0?t:typeof l=="function"?(i=l(n))!==null&&i!==void 0?i:t:l??t}if(_e(a)==="object"&&"whenState"in a){var d,u=a,c=ao(u.whenState,n),f=c?u.then:u.else;return f===void 0?t:typeof f=="function"?(d=f(n))!==null&&d!==void 0?d:t:f??t}return(r=a)!==null&&r!==void 0?r:t}function so(a,n){var t={};if(!a)return t;var e=Array.isArray(a)?a:[a],r=V(e),i;try{for(r.s();!(i=r.n()).done;){var o=i.value;if("when"in o){var s=o.when(n)?o.then:o.else;s&&Ja(t,s,n)}else if("whenState"in o){var l=ao(o.whenState,n)?o.then:o.else;l&&Ja(t,l,n)}else Ja(t,o,n)}}catch(d){r.e(d)}finally{r.f()}return t}function Ja(a,n,t){for(var e=0,r=Object.entries(n);e<r.length;e++){var i=Se(r[e],2),o=i[0],s=i[1];or.has(o)||(a[o]=Xd(s,t))}}var ua=(function(a){function n(){var t;return ye(this,n),t=Fe(this,n),t.rawEmitter=t,t}return Ie(n,a),be(n)})(Yi.EventEmitter);var lo=$i;function sr(a,n){var t=n.size;if(t!==0){var e=a.length;a.length+=t;var r=0;n.forEach(function(i){a[e+r]=i,r++})}}function uo(a){a=a||{};for(var n=0,t=arguments.length<=1?0:arguments.length-1;n<t;n++){var e=n+1<1||arguments.length<=n+1?void 0:arguments[n+1];e&&Object.assign(a,e)}return a}function Jt(a,n){for(var t in n)if(Object.prototype.hasOwnProperty.call(n,t)&&n[t]!==a[t])return!0;return!1}function co(a,n){var t=a,e=n;for(var r in t)if(Object.prototype.hasOwnProperty.call(t,r)&&t[r]!==e[r])return!1;for(var i in e)if(Object.prototype.hasOwnProperty.call(e,i)&&e[i]!==t[i])return!1;return!0}function It(a,n,t){t?a.add(n):a.size>0&&a.delete(n)}var fo=Ht(lr());var go={easing:"quadraticInOut",duration:150};function xt(a){return a.labelVisibility==="visible"&&a.visibility!=="hidden"}function dr(a){return a.backdropVisibility==="visible"&&a.visibility!=="hidden"}function ca(a){return[a.rotationAlignment==="graph"?1:0,a.labelRotationAlignment==="graph"?1:0]}function ur(a,n,t){var e=a[n];if(e)for(var r=0;r<e.length;r++){var i=e[r];if(!(t<i.offset||t>=i.offset+i.count)){if(i.count===1)e.splice(r,1);else if(t===i.offset)i.offset++,i.count--;else if(t===i.offset+i.count-1)i.count--;else{var o=t+1,s=i.offset+i.count-o;i.count=t-i.offset,e.splice(r+1,0,{offset:o,count:s})}return}}}function cr(a,n,t){if(!a[n]){a[n]=[{offset:t,count:1}];return}for(var e=a[n],r=e.length,i=0;i<e.length;i++)if(t<e[i].offset){r=i;break}var o=r>0?e[r-1]:null,s=r<e.length?e[r]:null,l=o&&o.offset+o.count===t,d=s&&t+1===s.offset;l&&d?(o.count+=1+s.count,e.splice(r,1)):l?o.count++:d?(s.offset--,s.count++):e.splice(r,0,{offset:t,count:1})}function po(a){if(!(0,fo.default)(a))throw new Error("Sigma: invalid graph instance.")}function ha(a){var n=Se(a.x,2),t=n[0],e=n[1],r=Se(a.y,2),i=r[0],o=r[1],s=Math.max(e-t,o-i),l=(e+t)/2,d=(o+i)/2;(s===0||Math.abs(s)===1/0||isNaN(s))&&(s=1),isNaN(l)&&(l=0),isNaN(d)&&(d=0);var u=function(f){return{x:.5+(f.x-l)/s,y:.5+(f.y-d)/s}};return u.applyTo=function(c){c.x=.5+(c.x-l)/s,c.y=.5+(c.y-d)/s},u.inverse=function(c){return{x:l+s*(c.x-.5),y:d+s*(c.y-.5)}},u.ratio=s,u}var fa={hideEdgesOnMove:!1,hideLabelsOnMove:!1,renderLabels:!0,renderEdgeLabels:!1,edgeLabelAnchors:"nodeLabels",enableEdgeEvents:!1,nodeLabelEvents:!1,edgeLabelEvents:!1,pickingDownSizingRatio:2,nodePickingPadding:0,edgePickingPadding:4,labelPickingPadding:10,stagePadding:30,minEdgeThickness:1.7,minNodeSize:0,antiAliasingFeather:1,antialiasEdges:!0,antialiasNodes:!0,dragTimeout:100,draggedEventsTolerance:3,inertiaDuration:200,inertiaRatio:3,zoomDuration:250,zoomingRatio:1.7,doubleClickTimeout:300,doubleClickZoomingRatio:2.2,doubleClickZoomingDuration:200,tapMoveTolerance:10,zoomToSizeRatioFunction:Math.sqrt,itemSizesReference:"positions",autoRescale:!0,autoRescaleContent:"positions",enableNodeDrag:!1,getDraggedNodes:function(n){return[n]},getNodeDragPosition:null,setNodeDragPosition:null,dragPositionToAttributes:null,labelDensity:1,labelGridCellSize:100,labelRenderedSizeThreshold:6,labelPixelSnapping:!0,minCameraRatio:null,maxCameraRatio:null,enableCameraZooming:!0,enableCameraPanning:!0,enableCameraRotation:!0,enableCameraMouseRotation:!0,cameraPanBoundaries:null,gestureTarget:"graph",sharedGestureWheelMessage:"Use Ctrl + scroll to zoom the graph",sharedGestureAppleWheelMessage:"Use ⌘ + scroll to zoom the graph",sharedGestureTouchMessage:"Use two fingers to move the graph",allowInvalidContainer:!1,DEBUG_displayPickingLayer:!1,DEBUG_logShaders:!1,DEBUG_logRenderStats:!1,DEBUG_gpuTimerQueries:!1};function ga(a){if(typeof a.labelDensity!="number"||a.labelDensity<0)throw new Error("Settings: invalid `labelDensity`. Expecting a positive number.");var n=a.minCameraRatio,t=a.maxCameraRatio;if(typeof n=="number"&&typeof t=="number"&&t<n)throw new Error("Settings: invalid camera ratio boundaries. Expecting `maxCameraRatio` to be greater than `minCameraRatio`.");if(a.setNodeDragPosition&&a.dragPositionToAttributes)throw new Error("Settings: `setNodeDragPosition` and `dragPositionToAttributes` cannot be used together. Apply the transform inside `setNodeDragPosition` instead.")}function vo(a){return uo({},fa,a)}var Yd=new Set(["italic","oblique"]),Kd=new Set(["bold","bolder","lighter"]);function pa(a){for(var n="normal",t="normal",e=a.trim(),r=e.split(/\s+/),i=0,o=0;o<r.length;o++){var s=r[o].toLowerCase();if(Yd.has(s))t=s,i=o+1;else if(Kd.has(s)||/^\d{3}$/.test(s))n=s,i=o+1;else if(s==="normal")i=o+1;else break}var l=r.slice(i).join(" ");return{family:l||e,weight:n,style:t}}function en(a,n,t){var e=document.createElement(a);if(n)for(var r in n)e.style[r]=n[r];if(t)for(var i in t)e.setAttribute(i,t[i]);return e}function wn(){return typeof window.devicePixelRatio<"u"?window.devicePixelRatio:1}var Ao=Ht(yn());function Zd(a){var n=a.type===WebGL2RenderingContext.FLOAT&&!a.normalized,t=a.type===WebGL2RenderingContext.UNSIGNED_BYTE&&a.size===4&&a.normalized;if(!n&&!t)throw new Error('Attribute "'.concat(a.name,'" is invalid: only non-normalized FLOAT and normalized UNSIGNED_BYTE with size 4 are supported.'));return a.normalized?1:a.size}function hr(a){var n=0;return a.forEach(function(t){return n+=Zd(t)}),n}function Do(a,n,t){var e=a==="VERTEX"?n.VERTEX_SHADER:n.FRAGMENT_SHADER,r=n.createShader(e);if(r===null)throw new Error("loadShader: error while creating the shader");n.shaderSource(r,t),n.compileShader(r);var i=n.getShaderParameter(r,n.COMPILE_STATUS);if(!i){var o=n.getShaderInfoLog(r);throw n.deleteShader(r),new Error(`loadShader: error while compiling the shader:
`.concat(o,`
`).concat(t))}return r}function gr(a,n){return Do("VERTEX",a,n)}function pr(a,n){return Do("FRAGMENT",a,n)}function vr(a,n){var t=a.createProgram();if(t===null)throw new Error("loadProgram: error while creating the program.");var e,r;for(e=0,r=n.length;e<r;e++)a.attachShader(t,n[e]);a.linkProgram(t);var i=a.getProgramParameter(t,a.LINK_STATUS);if(!i){var o=a.getProgramInfoLog(t);throw a.deleteProgram(t),new Error("loadProgram: error while linking the program: ".concat(o))}return t}function mo(a){var n=a.gl,t=a.buffer,e=a.program,r=a.vertexShader,i=a.fragmentShader;n.deleteShader(r),n.deleteShader(i),n.deleteProgram(e),n.deleteBuffer(t)}function Ge(a){return a%1===0?a.toFixed(1):a.toString()}var _a=new Map,Ro=new Map,Qd=0;function Co(a,n){var t,e=(t=a.variables)===null||t===void 0||(t=t[n.source||n.name.replace(/^a_/,"")])===null||t===void 0?void 0:t.default,r=typeof e=="number"?e:typeof n.defaultValue=="number"?n.defaultValue:0;return Ge(r)}function Ta(a,n,t){var e,r=arguments.length>3&&arguments[3]!==void 0?arguments[3]:function(o){return"v_".concat(o.name.replace(/^a_/,""))},i=[n,t].concat(re(a.uniforms.filter(function(o){return o.type==="float"}).map(function(o){var s;return Ge((s=o.value)!==null&&s!==void 0?s:0)})),re(((e=a.attributes)!==null&&e!==void 0?e:[]).map(r)));return"sdf_".concat(a.name,"(").concat(i.join(", "),")")}function Jd(a){var n,t=a.name,e=a.uniforms.filter(function(o){return o.type==="float"&&o.value!==void 0&&o.value!==0}).map(function(o){return"".concat(o.name.replace("u_",""),"=").concat(o.value)}).sort(),r=((n=a.attributes)!==null&&n!==void 0?n:[]).map(function(o){var s;return"".concat(o.name,"@").concat((s=o.source)!==null&&s!==void 0?s:"","=").concat(Co(a,o))}),i=[].concat(re(e),re(r));return i.length>0&&(t+="#"+i.join("#")),t}function eu(a){var n=Jd(a);if(!_a.has(n)){var t={},e=V(a.uniforms),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;i.type==="float"&&i.value!==void 0&&(t[i.name]=i.value)}}catch(o){e.e(o)}finally{e.f()}_a.set(n,{shape:a,uniformValues:t,slug:n}),Ro.set(n,Qd++)}return n}function kn(a){var n;return(n=Ro.get(a))!==null&&n!==void 0?n:-1}function ko(a){var n=[],t=new Set,e=new Set,r=/mat2 rotate2D\(float angle\)\s*\{[^}]+\}/,i=V(a),o;try{for(i.s();!(o=i.n()).done;){var s=o.value;if(!e.has(s.name)){e.add(s.name);var l=s.glsl;r.test(l)&&(t.has("rotate2D")?l=l.replace(r,""):t.add("rotate2D")),n.push(l)}}}catch(d){i.e(d)}finally{i.f()}return n.join(`
`)}function tu(){return ko(Array.from(_a.values()).map(function(a){return a.shape}))}function nu(a){var n=Array.from(_a.entries());if(n.length===0)return`
float querySDF(int shapeId, vec2 uv, float size) {
  return length(uv) - size;
}
`;var t=n.map(function(e,r){var i=Se(e,2),o=i[0],s=i[1].shape,l=Ta(s,"uv","size",function(d){var u=d.name.replace(/^a_/,"");return a!=null&&a.has(u)?"g_".concat(u):Co(s,d)});return"    case ".concat(r,": return ").concat(l,"; // ").concat(o)}).join(`
`);return`
float querySDF(int shapeId, vec2 uv, float size) {
  switch (shapeId) {
`.concat(t,`
    default: return length(uv) - size;
  }
}
`)}function mr(a){return ko(a)}function Ln(a){return re(new Map(a.flatMap(function(n){return n.uniforms}).map(function(n){return[n.name,n]})).values())}function au(a,n){if(a.length===0)return`
void queryNodeSDF(int shapeId, vec2 uv, float size) {
  context.sdf = length(uv) - size;
  context.inradiusFactor = 1.0;
}
`;var t=function(c){return Ta(c,"uv","size")},e=function(c){var f,h;return(f=c.inradiusFactorGLSL)!==null&&f!==void 0?f:Ge((h=c.inradiusFactor)!==null&&h!==void 0?h:1)};if(a.length===1){var r=a[0];return`
void queryNodeSDF(int shapeId, vec2 uv, float size) {
  context.sdf = `.concat(t(r),`;
  context.inradiusFactor = `).concat(e(r),`;
}
`)}var i=a.map(function(u,c){return"    case ".concat(c,": // ").concat(u.name,`
      context.sdf = `).concat(t(u),`;
      context.inradiusFactor = `).concat(e(u),`;
      break;`)}).join(`
`),o=a[0],s="",l="shapeId";if(n&&n.length>1){var d=n.map(function(u,c){return"    case ".concat(u,": return ").concat(c,"; // ").concat(a[c].name)}).join(`
`);s=`
int globalToLocalShapeId(int globalId) {
  switch (globalId) {
`.concat(d,`
    default: return 0;
  }
}
`),l="globalToLocalShapeId(shapeId)"}return"".concat(s,`
void queryNodeSDF(int shapeId, vec2 uv, float size) {
  switch (`).concat(l,`) {
`).concat(i,`
    default:
      context.sdf = `).concat(t(o),`;
      context.inradiusFactor = `).concat(e(o),`;
  }
}
`)}var nn={right:0,left:1,above:2,below:3,over:4},an=5,yr=3,Lo=`
float matrixScaleX = length(vec2(u_matrix[0][0], u_matrix[1][0]));
float nodeRadiusGraphSpace = nodeSize * u_correctionRatio / u_sizeRatio * 2.0;
float nodeRadiusNDC = nodeRadiusGraphSpace * matrixScaleX;
float nodeRadiusPixels = nodeRadiusNDC * u_resolution.x / 2.0;
`,ru=`
mat2 rotate2D(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, -s, s, c);
}
`,Po=`
vec2 getLabelDirection(float positionMode) {
  if (positionMode < 0.5) return vec2(1.0, 0.0);   // Right
  if (positionMode < 1.5) return vec2(-1.0, 0.0);  // Left
  if (positionMode < 2.5) return vec2(0.0, -1.0);  // Above
  if (positionMode < 3.5) return vec2(0.0, 1.0);   // Below
  return vec2(0.0);                                 // Over (centered)
}
`,iu=`
float sdfBox(vec2 p, vec2 halfSize) {
  vec2 d = abs(p) - halfSize;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
`,ou=`
float sdfRotatedBox(vec2 p, vec2 halfSize, float angle) {
  float c = cos(-angle);
  float s = sin(-angle);
  vec2 rotatedP = mat2(c, -s, s, c) * p;
  return sdfBox(rotatedP, halfSize);
}
`,su=`
float sdfRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 d = abs(p) - halfSize + radius;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;
}
`,lu=`
float sdfRoundedRotatedBox(vec2 p, vec2 halfSize, float angle, float radius) {
  float c = cos(-angle);
  float s = sin(-angle);
  vec2 rotatedP = mat2(c, -s, s, c) * p;
  return sdfRoundedBox(rotatedP, halfSize, radius);
}
`,Fo=`
vec2 labelBoxCenter(float positionMode, float labelStart, vec2 halfSize, float textHalfY) {
  if (positionMode < 0.5) return vec2(labelStart + halfSize.x, 0.0);    // right
  if (positionMode < 1.5) return vec2(-(labelStart + halfSize.x), 0.0); // left
  if (positionMode < 2.5) return vec2(0.0, -(labelStart + textHalfY));  // above
  if (positionMode < 3.5) return vec2(0.0, labelStart + textHalfY);     // below
  return vec2(0.0);                                                     // over
}
`,br=2,pt=`
uniform float u_minNodeSize;
vec4 readNodeData(sampler2D nodeDataTexture, int nodeDataTextureWidth, int nodeIndex) {
  int t = nodeIndex * `.concat(br,`;
  ivec2 coord = ivec2(t % nodeDataTextureWidth, t / nodeDataTextureWidth);
  vec4 data = texelFetch(nodeDataTexture, coord, 0);
  data.z = max(data.z, u_minNodeSize);
  return data;
}
`),Mt=`
vec4 readNodeFlags(sampler2D nodeDataTexture, int nodeDataTextureWidth, int nodeIndex) {
  int t = nodeIndex * `.concat(br,` + 1;
  ivec2 coord = ivec2(t % nodeDataTextureWidth, t / nodeDataTextureWidth);
  return texelFetch(nodeDataTexture, coord, 0);
}
`),du=`
vec4 readNodeColor(sampler2D nodeDataTexture, int nodeDataTextureWidth, int nodeIndex) {
  int t = nodeIndex * `.concat(br,` + 1;
  ivec2 coord = ivec2(t % nodeDataTextureWidth, t / nodeDataTextureWidth);
  vec4 texel = texelFetch(nodeDataTexture, coord, 0);
  float r = floor(texel.b / 65536.0);
  float g = floor(mod(texel.b, 65536.0) / 256.0);
  float b = mod(texel.b, 256.0);
  return vec4(r / 255.0, g / 255.0, b / 255.0, texel.a);
}
`),rn=`
vec4 readFrameTexel(sampler2D frameTexture, int frameTextureWidth, int index) {
  ivec2 coord = ivec2(index % frameTextureWidth, index / frameTextureWidth);
  return texelFetch(frameTexture, coord, 0);
}
`;function uu(a,n){var t=function(o){return Ta(o,"uv","size")};if(a.length===1)return{code:yo(t(a[0])),multiShape:!1};var e=a.map(function(i,o){return"    case ".concat(n?n[o]:o,": return ").concat(t(i),";")}).join(`
`),r=`
float queryShapeSDF(int shapeId, vec2 uv, float size) {
  switch (shapeId) {
`.concat(e,`
    default: return `).concat(t(a[0]),`;
  }
}
int g_shapeId;
`).concat(yo("queryShapeSDF(g_shapeId, uv, size)"),`
`);return{code:r,multiShape:!0}}function yo(a){return`
float findEdgeDistance(vec2 direction, float size) {
  float lo = 0.0, hi = 2.0;
  for (int i = 0; i < 8; i++) {
    float mid = (lo + hi) * 0.5;
    vec2 uv = direction * mid;
    if (`.concat(a,` < 0.0) lo = mid; else hi = mid;
  }
  return (lo + hi) * 0.5;
}
`)}function cu(a,n){for(;!{}.hasOwnProperty.call(a,n)&&(a=Lt(a))!==null;);return a}function fr(){return fr=typeof Reflect<"u"&&Reflect.get?Reflect.get.bind():function(a,n,t){var e=cu(a,n);if(e){var r=Object.getOwnPropertyDescriptor(e,n);return r.get?r.get.call(arguments.length<3?a:t):r.value}},fr.apply(null,arguments)}function Be(a,n,t,e){var r=fr(Lt(1&e?a.prototype:a),n,t);return 2&e&&typeof r=="function"?function(i){return r.apply(t,i)}:r}var hu=1024,fu=1.5,Io=-1,Sa=(function(){function a(n,t){var e=arguments.length>2&&arguments[2]!==void 0?arguments[2]:hu;ye(this,a),E(this,"texture",null),E(this,"dirty",!1),E(this,"dirtyRangeStart",1/0),E(this,"dirtyRangeEnd",-1),E(this,"indexMap",new Map),E(this,"keys",[]),E(this,"freeIndices",[]),E(this,"nextIndex",0),this.gl=n,this.maxTextureSize=n.getParameter(n.MAX_TEXTURE_SIZE),this.TEXELS_PER_ITEM=t,this.capacity=this.roundUpToPowerOfTwo(e);var r=this.computeTextureDimensions(this.capacity);this.textureWidth=r.width,this.textureHeight=r.height,this.data=new Float32Array(this.textureWidth*this.textureHeight*4),this.createTexture()}return be(a,[{key:"computeTextureDimensions",value:function(t){var e=t*this.TEXELS_PER_ITEM,r=Math.min(e,this.maxTextureSize),i=Math.ceil(e/r);return{width:r,height:i}}},{key:"roundUpToPowerOfTwo",value:function(t){return Math.pow(2,Math.ceil(Math.log2(Math.max(1,t))))}},{key:"createTexture",value:function(){var t=this.gl;this.texture=t.createTexture(),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,this.texture),t.texImage2D(t.TEXTURE_2D,0,t.RGBA32F,this.textureWidth,this.textureHeight,0,t.RGBA,t.FLOAT,this.data),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.bindTexture(t.TEXTURE_2D,null)}},{key:"resize",value:function(t){if(!(t<=this.capacity)){var e=this.roundUpToPowerOfTwo(Math.ceil(t*fu)),r=this.gl,i=this.computeTextureDimensions(e),o=new Float32Array(i.width*i.height*4);o.set(this.data),this.texture&&r.deleteTexture(this.texture),this.data=o,this.capacity=e,this.textureWidth=i.width,this.textureHeight=i.height,this.createTexture(),this.dirty=!0,this.dirtyRangeStart=0,this.dirtyRangeEnd=this.nextIndex}}},{key:"allocate",value:function(t){var e=this.indexMap.get(t);if(e!==void 0)return e;var r;return this.freeIndices.length>0?r=this.freeIndices.pop():(r=this.nextIndex++,r>=this.capacity&&this.resize(r+1)),this.indexMap.set(t,r),this.keys[r]=t,r}},{key:"free",value:function(t){var e=this.indexMap.get(t);if(e!==void 0){this.indexMap.delete(t),this.keys[e]=void 0,this.freeIndices.push(e);for(var r=e*this.TEXELS_PER_ITEM*4,i=0;i<this.TEXELS_PER_ITEM*4;i++)this.data[r+i]=0;this.markDirty(e)}}},{key:"getKeyAt",value:function(t){return this.keys[t]}},{key:"getIndex",value:function(t){var e;return(e=this.indexMap.get(t))!==null&&e!==void 0?e:-1}},{key:"has",value:function(t){return this.indexMap.has(t)}},{key:"markDirty",value:function(t){this.dirty=!0,this.dirtyRangeStart=Math.min(this.dirtyRangeStart,t),this.dirtyRangeEnd=Math.max(this.dirtyRangeEnd,t+1)}},{key:"upload",value:function(){if(!(!this.dirty||!this.texture)){var t=this.gl,e=this.textureWidth;t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,this.texture);var r=this.dirtyRangeStart*this.TEXELS_PER_ITEM,i=Math.min(this.dirtyRangeEnd*this.TEXELS_PER_ITEM,this.capacity*this.TEXELS_PER_ITEM);if(r<i)for(var o=Math.floor(r/e),s=Math.floor((i-1)/e),l=o;l<=s;l++){var d=l*e,u=Math.min(d+e,this.capacity*this.TEXELS_PER_ITEM),c=Math.max(r,d),f=Math.min(i,u);if(c<f){var h=c-d,v=f-c,g=this.data.subarray(c*4,f*4);t.texSubImage2D(t.TEXTURE_2D,0,h,l,v,1,t.RGBA,t.FLOAT,g)}}t.bindTexture(t.TEXTURE_2D,null),this.dirty=!1,this.dirtyRangeStart=1/0,this.dirtyRangeEnd=-1}}},{key:"bind",value:function(t){var e=this.gl;e.activeTexture(e.TEXTURE0+t),e.bindTexture(e.TEXTURE_2D,this.texture)}},{key:"getTexture",value:function(){return this.texture}},{key:"getCapacity",value:function(){return this.capacity}},{key:"getTextureWidth",value:function(){return this.textureWidth}},{key:"getTextureHeight",value:function(){return this.textureHeight}},{key:"getTexelsPerItem",value:function(){return this.TEXELS_PER_ITEM}},{key:"getCount",value:function(){return this.indexMap.size}},{key:"getHighWaterMark",value:function(){return this.nextIndex}},{key:"isDirty",value:function(){return this.dirty}},{key:"clear",value:function(){this.indexMap.clear(),this.keys=[],this.freeIndices=[],this.nextIndex=0,this.data.fill(0),this.dirty=!0,this.dirtyRangeStart=0,this.dirtyRangeEnd=this.capacity}},{key:"restore",value:function(){this.createTexture(),this.dirty=!1,this.dirtyRangeStart=1/0,this.dirtyRangeEnd=-1}},{key:"kill",value:function(){this.texture&&(this.gl.deleteTexture(this.texture),this.texture=null),this.indexMap.clear(),this.keys=[],this.freeIndices=[]}}])})();function nt(a){var n={},t={},e=0,r=V(a),i;try{for(r.s();!(i=r.n()).done;){var o=i.value,s=V(o.attributes),l;try{for(s.s();!(l=s.n()).done;){var d=l.value,u=d.name.replace(/^a_/,"");u in n||(n[u]=e,t[u]=d,e+=d.size)}}catch(c){s.e(c)}finally{s.f()}}}catch(c){r.e(c)}finally{r.f()}return{floatsPerItem:e,texelsPerItem:Math.max(1,Math.ceil(e/4)),offsets:n,specs:t}}var Ea=(function(a){function n(t,e,r){var i;return ye(this,n),i=Fe(this,n,[t,e.texelsPerItem,r]),i.floatsPerItem=e.floatsPerItem,i}return Ie(n,a),be(n,[{key:"updateAllAttributes",value:function(e,r){var i=this.indexMap.get(e);i===void 0&&(i=this.allocate(e));for(var o=i*this.TEXELS_PER_ITEM*4,s=Math.min(r.length,this.floatsPerItem),l=0;l<s;l++)this.data[o+l]=r[l];this.markDirty(i)}},{key:"updateAllAttributesAtRow",value:function(e,r){e>=this.capacity&&this.resize(e+1);for(var i=e*this.TEXELS_PER_ITEM*4,o=Math.min(r.length,this.floatsPerItem),s=0;s<o;s++)this.data[i+s]=r[s];this.markDirty(e)}}])})(Sa);function wa(a,n,t){for(var e=[],r=new Set,i=0;i<a.length;i++){var o=a[i],s=V(o.attributes),l;try{for(s.s();!(l=s.n()).done;){var d=l.value,u=d.name.replace(/^a_/,"");if(!r.has(u)){r.add(u);var c=n.offsets[u];if(c!==void 0){var f=t?.get(i);e.push({sourceKey:d.source||u,packedOffset:c,size:d.size,isColor:d.size===4&&!!d.normalized,defaultNum:typeof d.defaultValue=="number"?d.defaultValue:d.defaultValue===!0?1:0,defaultColor:typeof d.defaultValue=="string"?d.defaultValue:"",sourceIndex:i,hasLifecycleHook:!!(f!=null&&f.getAttributeData)})}}}}catch(h){s.e(h)}finally{s.f()}}return e}function Aa(a,n,t,e,r,i){t.fill(0);for(var o=0,s=a.length;o<s;o++){var l=a[o],d=l.packedOffset,u=void 0;if(l.hasLifecycleHook){var c=r.get(l.sourceIndex-i);u=c.getAttributeData(n,l.sourceKey),u===null&&(u=n[l.sourceKey])}else u=n[l.sourceKey];if(l.isColor){var f=typeof u=="string"?u:l.defaultColor||e,h=bt(f),v=Se(h,4),g=v[0],m=v[1],p=v[2],y=v[3];t[d]=g/255,t[d+1]=m/255,t[d+2]=p/255,t[d+3]=y/255}else if(l.size===1)t[d]=typeof u=="number"?u:typeof u=="boolean"?u?1:0:l.defaultNum;else{var x=Array.isArray(u)?u:null;if(x)for(var S=0;S<l.size;S++){var _;t[d+S]=(_=x[S])!==null&&_!==void 0?_:0}}}}var va=["r","g","b","a"];function tn(a,n){var t=a.offsets,e=a.specs,r=a.texelsPerItem,i=a.floatsPerItem,o=Object.keys(t);if(o.length===0||i===0)return{fetchCode:"",varyingAssignments:""};var s=n.varPrefix,l=n.baseTexelExpr,d=n.textureWidthUniform,u=n.textureSamplerUniform,c=n.outputPrefix,f=c===void 0?"v_":c,h=[];h.push("  int ".concat(s,"BaseTexel = ").concat(l,";")),h.push("");for(var v=0;v<r;v++)h.push("  ivec2 ".concat(s,"Coord").concat(v," = ivec2((").concat(s,"BaseTexel + ").concat(v,") % ").concat(d,", (").concat(s,"BaseTexel + ").concat(v,") / ").concat(d,");")),h.push("  vec4 ".concat(s,"Texel").concat(v," = texelFetch(").concat(u,", ").concat(s,"Coord").concat(v,", 0);"));h.push("");for(var g=[],m=function(){var S=y[p],_=e[S],T=t[S],C=Math.floor(T/4),D=T%4,P="".concat(s,"Texel").concat(C),k="".concat(s,"Texel").concat(C+1),I="".concat(s,"Fetched_").concat(S);if(_.size===1)h.push("  float ".concat(I," = ").concat(P,".").concat(va[D],";"));else if(_.size===4&&D===0)h.push("  vec4 ".concat(I," = ").concat(P,";"));else{var L=D+_.size;if(L<=4){var G="vec".concat(_.size),A=va.slice(D,L).join("");h.push("  ".concat(G," ").concat(I," = ").concat(P,".").concat(A,";"))}else{var R=_.size===4?"vec4":"vec".concat(_.size),z=va.slice(D).map(function(W){return"".concat(P,".").concat(W)}),B=va.slice(0,L-4).map(function(W){return"".concat(k,".").concat(W)}),M=[].concat(re(z),re(B)).join(", ");h.push("  ".concat(R," ").concat(I," = ").concat(R,"(").concat(M,");"))}}g.push("  ".concat(f).concat(S," = ").concat(I,";"))},p=0,y=o;p<y.length;p++)m();return{fetchCode:h.join(`
`),varyingAssignments:g.join(`
`)}}function xr(a,n,t){if(!(!n||t.type==="sampler2D"))switch(t.type){case"float":a.uniform1f(n,t.value);break;case"int":case"bool":a.uniform1i(n,t.value);break;case"vec2":a.uniform2fv(n,t.value);break;case"vec3":a.uniform3fv(n,t.value);break;case"vec4":a.uniform4fv(n,t.value);break;case"mat3":a.uniformMatrix3fv(n,!1,t.value);break;case"mat4":a.uniformMatrix4fv(n,!1,t.value);break}}var gu=E(E(E(E(E(E(E(E({},WebGL2RenderingContext.BOOL,1),WebGL2RenderingContext.BYTE,1),WebGL2RenderingContext.UNSIGNED_BYTE,1),WebGL2RenderingContext.SHORT,2),WebGL2RenderingContext.UNSIGNED_SHORT,2),WebGL2RenderingContext.INT,4),WebGL2RenderingContext.UNSIGNED_INT,4),WebGL2RenderingContext.FLOAT,4);function ma(a){var n=a.match(/^(#version[^\n]*\n)/);return n?n[1]+`#define PICKING_MODE
`+a.slice(n[1].length):`#define PICKING_MODE
`+a}var Gt=(function(){function a(n,t,e){ye(this,a),E(this,"floats",new Float32Array),E(this,"ints",new Uint32Array),E(this,"constantArray",new Float32Array),E(this,"capacity",0),E(this,"verticesCount",0),E(this,"bufferGeneration",0),E(this,"uploadedGeneration",new Map),E(this,"constantBufferGeneration",0),E(this,"uploadedConstantGeneration",new Map),E(this,"renderOffset",0),E(this,"renderCount",-1),E(this,"debugStats",{drawCalls:0,verticesDrawn:0,bufferUploadBytes:0}),E(this,"shadersLogged",!1),E(this,"pickProgram",null);var r=this.getDefinition();if(this.VERTICES=r.VERTICES,this.VERTEX_SHADER_SOURCE=r.VERTEX_SHADER_SOURCE,this.FRAGMENT_SHADER_SOURCE=r.FRAGMENT_SHADER_SOURCE,this.UNIFORMS=r.UNIFORMS,this.ATTRIBUTES=r.ATTRIBUTES,this.METHOD=r.METHOD,this.CONSTANT_ATTRIBUTES="CONSTANT_ATTRIBUTES"in r?r.CONSTANT_ATTRIBUTES:[],this.CONSTANT_DATA="CONSTANT_DATA"in r?r.CONSTANT_DATA:[],this.isInstanced="CONSTANT_ATTRIBUTES"in r,this.ATTRIBUTES_ITEMS_COUNT=hr(this.ATTRIBUTES),this.STRIDE=this.VERTICES*this.ATTRIBUTES_ITEMS_COUNT,this.renderer=e,this.normalProgram=this.getProgramInfo("normal",n,r.VERTEX_SHADER_SOURCE,r.FRAGMENT_SHADER_SOURCE,null),this.pickProgram=this.getProgramInfo("pick",n,ma(r.VERTEX_SHADER_SOURCE),ma(r.FRAGMENT_SHADER_SOURCE),null),this.isInstanced){var i=hr(this.CONSTANT_ATTRIBUTES);if(this.CONSTANT_DATA.length!==this.VERTICES)throw new Error("Program: error while getting constant data (expected ".concat(this.VERTICES," items, received ").concat(this.CONSTANT_DATA.length," instead)"));this.constantArray=new Float32Array(this.CONSTANT_DATA.length*i);for(var o=0;o<this.CONSTANT_DATA.length;o++){var s=this.CONSTANT_DATA[o];if(s.length!==i)throw new Error("Program: error while getting constant data (one vector has ".concat(s.length," items instead of ").concat(i,")"));for(var l=0;l<s.length;l++)this.constantArray[o*i+l]=s[l]}this.STRIDE=this.ATTRIBUTES_ITEMS_COUNT}}return be(a,[{key:"kill",value:function(){mo(this.normalProgram),this.pickProgram&&mo(this.pickProgram)}},{key:"resetDebugStats",value:function(){this.debugStats.drawCalls=0,this.debugStats.verticesDrawn=0,this.debugStats.bufferUploadBytes=0}},{key:"getProgramInfo",value:function(t,e,r,i,o){var s=e.createBuffer();if(s===null)throw new Error("Program: error while creating the WebGL buffer.");var l=gr(e,r),d=pr(e,i),u=vr(e,[l,d]),c={};this.UNIFORMS.forEach(function(v){var g=e.getUniformLocation(u,v);g&&(c[v]=g)});var f={};this.ATTRIBUTES.forEach(function(v){f[v.name]=e.getAttribLocation(u,v.name)});var h;if(this.isInstanced&&(this.CONSTANT_ATTRIBUTES.forEach(function(v){f[v.name]=e.getAttribLocation(u,v.name)}),h=e.createBuffer(),h===null))throw new Error("Program: error while creating the WebGL constant buffer.");return{name:t,program:u,gl:e,frameBuffer:o,buffer:s,constantBuffer:h||{},uniformLocations:c,attributeLocations:f,isPicking:t==="pick",vertexShader:l,fragmentShader:d}}},{key:"bindProgram",value:function(t){var e=this,r=0,i=t.gl,o=t.buffer;if(this.isInstanced){if(i.bindBuffer(i.ARRAY_BUFFER,t.constantBuffer),r=0,this.CONSTANT_ATTRIBUTES.forEach(function(u){return r+=e.bindAttribute(u,t,r,!1)}),this.uploadedConstantGeneration.get(t.constantBuffer)!==this.constantBufferGeneration){var l;i.bufferData(i.ARRAY_BUFFER,this.constantArray,i.STATIC_DRAW),this.uploadedConstantGeneration.set(t.constantBuffer,this.constantBufferGeneration),(l=this.renderer)!==null&&l!==void 0&&l.getSetting("DEBUG_logRenderStats")&&(this.debugStats.bufferUploadBytes+=this.constantArray.byteLength)}if(i.bindBuffer(i.ARRAY_BUFFER,t.buffer),r=this.renderOffset*this.ATTRIBUTES_ITEMS_COUNT*Float32Array.BYTES_PER_ELEMENT,this.ATTRIBUTES.forEach(function(u){return r+=e.bindAttribute(u,t,r,!0)}),this.uploadedGeneration.get(o)!==this.bufferGeneration){var d;i.bufferData(i.ARRAY_BUFFER,this.floats,i.DYNAMIC_DRAW),this.uploadedGeneration.set(o,this.bufferGeneration),(d=this.renderer)!==null&&d!==void 0&&d.getSetting("DEBUG_logRenderStats")&&(this.debugStats.bufferUploadBytes+=this.floats.byteLength)}}else if(i.bindBuffer(i.ARRAY_BUFFER,o),r=0,this.ATTRIBUTES.forEach(function(u){return r+=e.bindAttribute(u,t,r)}),this.uploadedGeneration.get(o)!==this.bufferGeneration){var s;i.bufferData(i.ARRAY_BUFFER,this.floats,i.DYNAMIC_DRAW),this.uploadedGeneration.set(o,this.bufferGeneration),(s=this.renderer)!==null&&s!==void 0&&s.getSetting("DEBUG_logRenderStats")&&(this.debugStats.bufferUploadBytes+=this.floats.byteLength)}i.bindBuffer(i.ARRAY_BUFFER,null)}},{key:"unbindProgram",value:function(t){var e=this;this.isInstanced?(this.CONSTANT_ATTRIBUTES.forEach(function(r){return e.unbindAttribute(r,t,!1)}),this.ATTRIBUTES.forEach(function(r){return e.unbindAttribute(r,t,!0)})):this.ATTRIBUTES.forEach(function(r){return e.unbindAttribute(r,t)})}},{key:"bindAttribute",value:function(t,e,r,i){var o=gu[t.type];if(typeof o!="number")throw new Error('Program.bind: yet unsupported attribute type "'.concat(t.type,'"'));var s=e.attributeLocations[t.name],l=e.gl;if(s!==-1){l.enableVertexAttribArray(s);var d=this.isInstanced?(i?this.ATTRIBUTES_ITEMS_COUNT:hr(this.CONSTANT_ATTRIBUTES))*Float32Array.BYTES_PER_ELEMENT:this.ATTRIBUTES_ITEMS_COUNT*Float32Array.BYTES_PER_ELEMENT;l.vertexAttribPointer(s,t.size,t.type,t.normalized||!1,d,r),this.isInstanced&&i&&l.vertexAttribDivisor(s,1)}return t.size*o}},{key:"unbindAttribute",value:function(t,e,r){var i=e.attributeLocations[t.name],o=e.gl;i!==-1&&(o.disableVertexAttribArray(i),this.isInstanced&&r&&o.vertexAttribDivisor(i,0))}},{key:"reallocate",value:function(t){t!==this.capacity&&(this.capacity=t,this.verticesCount=this.VERTICES*t,this.floats=new Float32Array(this.isInstanced?this.capacity*this.ATTRIBUTES_ITEMS_COUNT:this.verticesCount*this.ATTRIBUTES_ITEMS_COUNT),this.ints=new Uint32Array(this.floats.buffer),this.invalidateBuffers())}},{key:"invalidateBuffers",value:function(){this.bufferGeneration++,this.constantBufferGeneration++}},{key:"hasNothingToRender",value:function(){return this.verticesCount===0}},{key:"setTypedUniform",value:function(t,e){var r;xr(e.gl,(r=e.uniformLocations[t.name])!==null&&r!==void 0?r:null,t)}},{key:"renderProgram",value:function(t,e){var r=e.gl,i=e.program,o=e.isPicking;o?r.disable(r.BLEND):r.enable(r.BLEND),r.useProgram(i),this.setUniforms(t,e),this.drawWebGL(this.METHOD,e)}},{key:"render",value:function(t,e,r){var i;if(!this.shadersLogged&&(i=this.renderer)!==null&&i!==void 0&&i.getSetting("DEBUG_logShaders")&&(this.shadersLogged=!0,console.log("[sigma] DEBUG_logShaders: ".concat(this.constructor.name),{normal:{vertexShaderSource:this.VERTEX_SHADER_SOURCE,fragmentShaderSource:this.FRAGMENT_SHADER_SOURCE},pick:{vertexShaderSource:ma(this.VERTEX_SHADER_SOURCE),fragmentShaderSource:ma(this.FRAGMENT_SHADER_SOURCE)}})),!this.hasNothingToRender()){this.renderOffset=e??0,this.renderCount=r??-1;var o=this.normalProgram.gl;if(o.bindFramebuffer(o.FRAMEBUFFER,null),o.viewport(0,0,t.width*t.pixelRatio,t.height*t.pixelRatio),this.bindProgram(this.normalProgram),this.renderProgram(t,this.normalProgram),this.unbindProgram(this.normalProgram),this.pickProgram&&t.pickingFrameBuffer){var s=Math.ceil(t.width*t.pixelRatio/t.downSizingRatio),l=Math.ceil(t.height*t.pixelRatio/t.downSizingRatio);o.bindFramebuffer(o.FRAMEBUFFER,t.pickingFrameBuffer),o.viewport(0,0,s,l),this.bindProgram(this.pickProgram),this.renderProgram(t,this.pickProgram),this.unbindProgram(this.pickProgram),o.bindFramebuffer(o.FRAMEBUFFER,null),o.viewport(0,0,t.width*t.pixelRatio,t.height*t.pixelRatio)}}}},{key:"drawWebGL",value:function(t,e){var r,i=e.gl,o=this.renderCount>=0?this.renderCount:this.capacity;(r=this.renderer)!==null&&r!==void 0&&r.getSetting("DEBUG_logRenderStats")&&(this.debugStats.drawCalls++,this.debugStats.verticesDrawn+=o*this.VERTICES),this.isInstanced?i.drawArraysInstanced(t,0,this.VERTICES,o):i.drawArrays(t,this.renderOffset*this.VERTICES,o*this.VERTICES)}}])})(),St=2,Pn=7,No={below:0,above:1,left:2,right:3};function pu(){var a=`#version 300 es
precision highp float;

uniform mat3 u_matrix;
uniform vec2 u_resolution;
uniform float u_labelPixelSnapping;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
uniform float u_pixelRatio;
uniform float u_labelMargin;
uniform float u_zoomLabelSizeRatio;

uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_nodeFrameTexture;
uniform int u_nodeFrameTextureWidth;

// Atlas size is fixed at 2048×2048 — matches AttachmentManager.ATLAS_SIZE.
uniform sampler2D u_atlasTexture;
const vec2 u_atlasSize = vec2(2048.0);

// Per-instance
in float a_nodeIndex;           // node-data texture index
in vec4 a_atlasRect;            // x, y, width, height in atlas pixels
in vec2 a_attachmentSize;       // attachment dimensions (CSS px)
in float a_positionMode;        // label position: 0=right 1=left 2=above 3=below 4=over
in float a_attachmentPlacement; // 0=below 1=above 2=left 3=right (relative to label)
in float a_labelWidth;          // label width (CSS px)
in float a_labelHeight;         // label height: font line box (CSS px)
in float a_textHeight;          // actual glyph height (CSS px)
in float a_labelAngle;          // label rotation angle (radians)

// Per-vertex (constant)
in vec2 a_quadCorner;           // [-1,-1], [1,-1], [-1,1], [1,1]

out vec2 v_texCoord;

`.concat(pt,`
`).concat(Mt,`
`).concat(rn,`
`).concat(Fo,`
`).concat(ru,`

void main() {
  int nodeIdx = int(a_nodeIndex);

  // Node data: (x, y, size, shapeId).
  vec4 nodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  vec2 nodePos = nodeData.xy;
  float nodeSize = nodeData.z;

  // Normalized edge distance from the shared frame texture (the frame-pass ran
  // the SDF search once; we just read the result).
  float edgeDist = readFrameTexel(u_nodeFrameTexture, u_nodeFrameTextureWidth, nodeIdx).r;

  // Per-node label rotation alignment: 0 = viewport, 1 = label turns with camera.
  float labelRotation = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx).g;

  vec3 nodeClip = u_matrix * vec3(nodePos, 1.0);

  // Node radius in physical pixels (matches label/background).
  float matrixScaleX = length(vec2(u_matrix[0][0], u_matrix[1][0]));
  float nodeRadiusGraphSpace = nodeSize * u_correctionRatio / u_sizeRatio * 2.0;
  float nodeRadiusPixels = nodeRadiusGraphSpace * matrixScaleX * u_resolution.x / 2.0;

  // CSS-px inputs -> physical px, scaled by the zoom-dependent label ratio, so
  // the attachment stays glued to the label box exactly as the label scales.
  float zoomScale = u_zoomLabelSizeRatio;
  vec2 labelHalf = vec2(a_labelWidth, a_labelHeight) * 0.5 * zoomScale * u_pixelRatio;
  vec2 attachHalf = a_attachmentSize * 0.5 * zoomScale * u_pixelRatio;
  float gap = `).concat(St.toFixed(1),` * zoomScale * u_pixelRatio;
  float labelMargin = u_labelMargin * zoomScale * u_pixelRatio;

  // Graph-aligned labels add the camera angle so the attachment orbits with the box.
  mat2 labelRotMat = rotate2D(a_labelAngle - labelRotation * u_cameraAngle);

  // Label box center relative to the node center (pre-rotation). The shape-aware
  // edge distance comes from the frame texture, so placement matches the label.
  vec2 boxCenter = vec2(0.0);
  if (a_positionMode < 4.0) {
    float labelStart = nodeRadiusPixels * edgeDist + labelMargin;
    float textHalf = a_textHeight * 0.5 * zoomScale * u_pixelRatio;
    boxCenter = labelBoxCenter(a_positionMode, labelStart, labelHalf, textHalf);
  }

  // Horizontal anchor of below/above attachments tracks the label position, so
  // the attachment hangs from the label edge nearest the node (or is centered
  // when the label itself is node-centered): right->left, left->right, else center.
  float anchorX = 0.0;
  if (a_positionMode < 0.5) anchorX = -labelHalf.x + attachHalf.x;       // right label
  else if (a_positionMode < 1.5) anchorX = labelHalf.x - attachHalf.x;   // left label

  // Attachment center relative to the box (pre-rotation, Y-down). This offset
  // depends only on the box, the gap and the attachment size — never the shape.
  vec2 attachCenter;
  if (a_attachmentPlacement < 0.5) {
    // below
    attachCenter = boxCenter + vec2(anchorX, labelHalf.y + gap + attachHalf.y);
  } else if (a_attachmentPlacement < 1.5) {
    // above
    attachCenter = boxCenter + vec2(anchorX, -(labelHalf.y + gap + attachHalf.y));
  } else if (a_attachmentPlacement < 2.5) {
    // left, top-aligned
    attachCenter = boxCenter + vec2(-(labelHalf.x + gap + attachHalf.x), -labelHalf.y + attachHalf.y);
  } else {
    // right, top-aligned
    attachCenter = boxCenter + vec2(labelHalf.x + gap + attachHalf.x, -labelHalf.y + attachHalf.y);
  }

  // Rotate the whole assembly by the label angle, around the node center.
  vec2 rotatedCenter = labelRotMat * attachCenter;
  vec2 cornerOffset = labelRotMat * (a_quadCorner * attachHalf);

  // Node center in screen px (Y-down).
  vec2 nodeScreen = vec2(
    (nodeClip.x + 1.0) * u_resolution.x,
    (1.0 - nodeClip.y) * u_resolution.y
  ) * 0.5;

  // Snap node center to the pixel grid so label/backdrop/attachment move as one.
  vec2 snapDelta = (round(nodeScreen) - nodeScreen) * u_labelPixelSnapping;

  // Snap the quad's top-left to integer pixels so atlas texels map 1:1.
  vec2 centerScreen = nodeScreen + rotatedCenter + snapDelta;
  vec2 topLeft = centerScreen - attachHalf;
  topLeft = mix(topLeft, round(topLeft), u_labelPixelSnapping);
  centerScreen = topLeft + attachHalf;

  vec2 vertexScreen = centerScreen + cornerOffset;
  gl_Position = vec4(
    vertexScreen.x * 2.0 / u_resolution.x - 1.0,
    1.0 - vertexScreen.y * 2.0 / u_resolution.y,
    0.0, 1.0
  );

  vec2 texOrigin = a_atlasRect.xy / u_atlasSize;
  vec2 texSize = a_atlasRect.zw / u_atlasSize;
  vec2 uv = (a_quadCorner + 1.0) / 2.0;
  v_texCoord = texOrigin + uv * texSize;
}
`);return a}var vu=`#version 300 es
precision highp float;

uniform sampler2D u_atlasTexture;

in vec2 v_texCoord;

layout(location = 0) out vec4 fragColor;
#ifdef PICKING_MODE
layout(location = 1) out vec4 pickColor;
#endif

void main() {
  // Canvas textures are premultiplied; output directly for (ONE, 1-SRC_ALPHA) blending
  vec4 color = texture(u_atlasTexture, v_texCoord);
  if (color.a < 0.01) discard;
  fragColor = color;
#ifdef PICKING_MODE
  pickColor = vec4(0.0); // Attachments are not pickable
#endif
}
`;function mu(a,n,t,e){var r,i,o=e.label,s=o===void 0?{}:o,l=(r=s.margin)!==null&&r!==void 0?r:an,d=(i=s.zoomToLabelSizeRatioFunction)!==null&&i!==void 0?i:function(){return 1},u=pu(),c=vu,f=(function(h){function v(){var g;ye(this,v);for(var m=arguments.length,p=new Array(m),y=0;y<m;y++)p[y]=arguments[y];return g=Fe(this,v,re(p)),E(g,"totalCount",0),E(g,"bufferCapacity",0),g}return Ie(v,h),be(v,[{key:"getDefinition",value:function(){var m=WebGL2RenderingContext,p=m.FLOAT,y=m.TRIANGLE_STRIP;return{VERTICES:4,VERTEX_SHADER_SOURCE:u,FRAGMENT_SHADER_SOURCE:c,METHOD:y,UNIFORMS:["u_matrix","u_resolution","u_labelPixelSnapping","u_sizeRatio","u_correctionRatio","u_cameraAngle","u_pixelRatio","u_labelMargin","u_zoomLabelSizeRatio","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_nodeFrameTexture","u_nodeFrameTextureWidth","u_atlasTexture"],ATTRIBUTES:[{name:"a_nodeIndex",size:1,type:p},{name:"a_atlasRect",size:4,type:p},{name:"a_attachmentSize",size:2,type:p},{name:"a_positionMode",size:1,type:p},{name:"a_attachmentPlacement",size:1,type:p},{name:"a_labelWidth",size:1,type:p},{name:"a_labelHeight",size:1,type:p},{name:"a_textHeight",size:1,type:p},{name:"a_labelAngle",size:1,type:p}],CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:p}],CONSTANT_DATA:[[-1,-1],[1,-1],[-1,1],[1,1]]}}},{key:"processAttachment",value:function(m,p){var y=this.floats,x=m*this.STRIDE;y[x++]=p.nodeIndex,y[x++]=p.atlasX,y[x++]=p.atlasY,y[x++]=p.atlasW,y[x++]=p.atlasH,y[x++]=p.attachWidth,y[x++]=p.attachHeight,y[x++]=p.positionMode,y[x++]=p.attachmentPlacement,y[x++]=p.labelWidth,y[x++]=p.labelHeight,y[x++]=p.textHeight,y[x++]=p.labelAngle}},{key:"setUniforms",value:function(m,p){var y=p.gl,x=p.uniformLocations;y.uniformMatrix3fv(x.u_matrix,!1,m.matrix),y.uniform2f(x.u_resolution,m.width*m.pixelRatio,m.height*m.pixelRatio),y.uniform1f(x.u_labelPixelSnapping,m.labelPixelSnapping),y.uniform1f(x.u_sizeRatio,m.sizeRatio),y.uniform1f(x.u_correctionRatio,m.correctionRatio),y.uniform1f(x.u_cameraAngle,m.cameraAngle),y.uniform1f(x.u_pixelRatio,m.pixelRatio),y.uniform1f(x.u_labelMargin,v.labelMargin),y.uniform1f(x.u_zoomLabelSizeRatio,1/d(m.zoomRatio)),y.uniform1i(x.u_nodeDataTexture,m.nodeDataTextureUnit),y.uniform1i(x.u_nodeDataTextureWidth,m.nodeDataTextureWidth),y.uniform1f(x.u_minNodeSize,m.minNodeSize*m.sizeRatio),y.uniform1i(x.u_nodeFrameTexture,m.nodeFrameTextureUnit),y.uniform1i(x.u_nodeFrameTextureWidth,m.nodeFrameTextureWidth),y.uniform1i(x.u_atlasTexture,Pn)}},{key:"reallocateAttachments",value:function(m){this.totalCount=m,m>this.bufferCapacity&&(this.bufferCapacity=Math.max(m,Math.ceil(this.bufferCapacity*1.5)||10),Be(v,"reallocate",this,3)([this.bufferCapacity]))}},{key:"hasNothingToRender",value:function(){return this.totalCount===0}},{key:"drawWebGL",value:function(m,p){var y=p.gl;this.totalCount!==0&&y.drawArraysInstanced(m,0,this.VERTICES,this.totalCount)}}])})(Gt);return E(f,"labelMargin",l),new f(a,n,t)}var _t=5;function Da(a,n){return[].concat(re(n),re(a.map(function(t){var e;return{attributes:(e=t.attributes)!==null&&e!==void 0?e:[]}})))}function on(a,n){var t=nt(Da(a,n)),e=new Set(a.flatMap(function(d){var u;return(u=d.attributes)!==null&&u!==void 0?u:[]}).map(function(d){return d.name.replace(/^a_/,"")})),r={},i={},o=V(e),s;try{for(o.s();!(s=o.n()).done;){var l=s.value;r[l]=t.offsets[l],i[l]=t.specs[l]}}catch(d){o.e(d)}finally{o.f()}return q(q({},t),{},{offsets:r,specs:i})}function yu(a,n){var t=new Set(["u_matrix","u_sizeRatio","u_correctionRatio","u_cameraAngle","u_pickingPadding","u_nodeDataTexture","u_layerAttributeTexture"]),e=new Set,r=a.flatMap(function(h){return h.uniforms}).filter(function(h){return t.has(h.name)||e.has(h.name)?!1:(e.add(h.name),!0)}).map(function(h){return"uniform ".concat(h.type," ").concat(h.name,";")}).join(`
`),i=n.flatMap(function(h){return h.uniforms}).filter(function(h){return t.has(h.name)||e.has(h.name)?!1:(e.add(h.name),!0)}).map(function(h){return"uniform ".concat(h.type," ").concat(h.name,";")}).join(`
`),o=Da(a,n),s=new Set,l=o.flatMap(function(h){return h.attributes}).filter(function(h){var v=h.name.replace(/^a_/,"");return s.has(v)?!1:(s.add(v),!0)}).map(function(h){var v=h.name.replace(/^a_/,""),g=h.size===1?"float":"vec".concat(h.size);return"out ".concat(g," v_").concat(v,";")}).join(`
`),d=tn(nt(o),{varPrefix:"layer",baseTexelExpr:"nodeIdx * u_layerAttributeTexelsPerNode",textureWidthUniform:"u_layerAttributeTextureWidth",textureSamplerUniform:"u_layerAttributeTexture"}),u=d.fetchCode,c=d.varyingAssignments,f=`#version 300 es

// Standard node attributes (per instance) - minimal buffer usage
in float a_nodeIndex;  // Index into node data texture AND layer attribute texture
in vec4 a_id;          // Node ID for picking
in float a_opacity;    // Node opacity, applied once to the final fragment

// Constant attributes (per vertex, same for all instances)
in vec2 a_quadCorner;  // (-1,-1), (1,-1), (1,1), (-1,1) for quad corners

// Standard uniforms
uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
#ifdef PICKING_MODE
uniform float u_pickingPadding;
#endif
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;

// Layer attribute texture uniforms
uniform sampler2D u_layerAttributeTexture;
uniform int u_layerAttributeTextureWidth;
uniform int u_layerAttributeTexelsPerNode;

`.concat(r,`
`).concat(i,`

// Standard varyings
out vec2 v_uv;                    // Normalized coordinates [-1, 1]
out vec4 v_id;
out float v_opacity;
out float v_antialiasingWidth;    // Width for antialiasing in UV space
out float v_pixelSize;            // Node size in pixels (for pixel-mode borders)
out float v_pixelToUV;            // Conversion factor: multiply by this to convert screen pixels to UV units
out float v_shapeId;              // Shape ID for multi-shape programs

// Layer varyings
`).concat(l,`

// Node-data fetch helpers (geometry texel + rotation-flags texel)
`).concat(pt,`
`).concat(Mt,`

void main() {
  // Fetch node geometry: vec4(x, y, size, shapeId).
  int nodeIdx = int(a_nodeIndex);

  // Hidden nodes are flagged with a negative row by NodeProgram.process(). Push
  // the whole quad outside the clip volume: every vertex lands at the same
  // out-of-range position, so the primitive is fully clipped and rasterizes
  // nothing — neither to the frame buffer nor to the picking buffer.
  if (nodeIdx < 0) {
    gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
    v_id = vec4(0.0);
    return;
  }

  vec4 nodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  vec2 a_position = nodeData.xy;
  float a_size = nodeData.z;
  v_shapeId = nodeData.w;  // Pass shape ID to fragment shader

  // Per-node rotation alignment: 0 = viewport (screen-upright), 1 = graph.
  float nodeRotation = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx).r;

`).concat(u,`

  // Calculate the actual size in pixels
  float size = a_size * u_correctionRatio / u_sizeRatio * 2.0;

  // In PICKING_MODE, inflate the quad by nodePickingPadding pixels on each side
  #ifdef PICKING_MODE
    float paddedSize = size + u_pickingPadding * u_correctionRatio;
    vec2 offset = a_quadCorner * paddedSize;
  #else
    vec2 offset = a_quadCorner * size;
  #endif
  // Counter-rotate the quad offset so viewport-aligned nodes stay upright as the
  // camera turns. Graph-aligned nodes (nodeRotation=1) skip it and turn with the
  // camera. The angle scales by (1 - nodeRotation) so both fall out of one path.
  {
    float ca = u_cameraAngle * (1.0 - nodeRotation);
    float c = cos(ca);
    float s = sin(ca);
    offset = mat2(c, s, -s, c) * offset;
  }
  vec2 position = a_position + offset;

  gl_Position = vec4(
    (u_matrix * vec3(position, 1)).xy,
    0,
    1
  );

  // In PICKING_MODE, UV is scaled beyond [-1, 1] to match the inflated quad
  #ifdef PICKING_MODE
    v_uv = a_quadCorner * (paddedSize / size);
  #else
    v_uv = a_quadCorner;
  #endif

  // Pass ID to fragment shader
  v_id = a_id;
  v_opacity = a_opacity;

  // Pass pixel size for layers that need pixel-mode calculations
  // Multiply by 2 because 'size' is half-width (offset from center), not full diameter
  v_pixelSize = size * 2.0;

  // Conversion factor from screen pixels to UV units
  // Same derivation as v_antialiasingWidth which represents ~1 pixel in UV space
  // P pixels in UV space = P * u_correctionRatio / size
  v_pixelToUV = u_correctionRatio / size;

  // We use an antialiasing width of 1px (so v_pixelToUV)
  v_antialiasingWidth = v_pixelToUV;

  // Pass layer attributes to fragment shader (fetched from texture)
`).concat(c,`
}
`);return f}function bu(a,n,t){var e=arguments.length>3&&arguments[3]!==void 0?arguments[3]:!0,r=n.map(function(v,g){var m="layer_".concat(v.name),p=[].concat(re(v.attributes.map(function(y){return"v_".concat(y.name.replace(/^a_/,""))})),re(v.uniforms.map(function(y){return y.name}))).join(", ");return"  // Layer ".concat(g+1,": ").concat(v.name,`
  color = blendOver(color, `).concat(m,"(").concat(p,"));")}).join(`

`),i=new Set(["u_correctionRatio"]),o=new Set,s=a.flatMap(function(v){return v.uniforms}).filter(function(v){return i.has(v.name)||o.has(v.name)?!1:(o.add(v.name),!0)}).map(function(v){return"uniform ".concat(v.type," ").concat(v.name,";")}).join(`
`),l=n.flatMap(function(v){return v.uniforms}).filter(function(v){return i.has(v.name)||o.has(v.name)?!1:(o.add(v.name),!0)}).map(function(v){return"uniform ".concat(v.type," ").concat(v.name,";")}).join(`
`),d=new Set,u=Da(a,n).flatMap(function(v){return v.attributes}).filter(function(v){var g=v.name.replace(/^a_/,"");return d.has(g)?!1:(d.add(g),!0)}).map(function(v){var g=v.name.replace(/^a_/,""),m=v.size===1?"float":"vec".concat(v.size);return"in ".concat(m," v_").concat(g,";")}).join(`
`),c=mr(a),f=au(a,t),h=`#version 300 es
precision highp float;

// Standard varyings
in vec2 v_uv;
in vec4 v_id;
in float v_opacity;
in float v_antialiasingWidth;
in float v_pixelSize;
in float v_pixelToUV;
in float v_shapeId;  // Shape ID for multi-shape programs

// Standard uniforms (needed for some layer calculations like pixel-mode borders)
uniform float u_correctionRatio;
#ifdef PICKING_MODE
uniform float u_pickingPadding;
#endif

// Shape uniforms
`.concat(s,`

// Layer uniforms
`).concat(l,`

// Layer varyings
`).concat(u,`

// Fragment output (single target - picking handled via separate pass)
out vec4 fragColor;

// LayerContext struct - provides rendering context to all layers
struct LayerContext {
  float sdf;             // Signed distance from shape boundary (negative inside)
  vec2 uv;               // UV coordinates [-1, 1], center at (0,0)
  float shapeSize;       // Effective shape size (~diameter) in UV space (1.0 - aaWidth)
  float shapeHalfSize;   // Effective shape half size (~radius) in UV space
  float pixelSize;       // Node full size (~diameter) in screen pixels
  float aaWidth;         // Anti-aliasing width for smooth transitions
  float correctionRatio; // Scaling factor for consistent rendering across zoom levels
  float pixelToUV;       // Conversion factor: multiply screen pixels by this to get UV units
  float inradiusFactor;  // Ratio of inradius to circumradius (shape depth factor)
};

LayerContext context;  // Global instance, populated before layer calls

// Alpha "over" compositing for layer blending
vec4 blendOver(vec4 bg, vec4 fg) {
  float a = fg.a;
  return vec4(mix(bg.rgb, fg.rgb, a), bg.a + a * (1.0 - bg.a));
}

// SDF shape functions
`).concat(c,`

// Shape selector function (sets context.sdf and context.inradiusFactor)
`).concat(f,`

// Layer functions
`).concat(n.map(function(v){return v.glsl}).join(`

`),`

void main() {
  // 1. Setup LayerContext (available to all layer functions)
  context.shapeSize = 1.0 - v_antialiasingWidth;
  context.shapeHalfSize = context.shapeSize * 0.5;
  context.pixelSize = v_pixelSize;
  context.uv = v_uv;
  context.aaWidth = v_antialiasingWidth;
  context.correctionRatio = u_correctionRatio;
  context.pixelToUV = v_pixelToUV;

  // Query shape SDF based on shapeId (sets context.sdf and context.inradiusFactor)
  queryNodeSDF(int(v_shapeId), v_uv, context.shapeSize);

  // 2. Early discard for pixels fully outside the shape (with AA margin)
  // In PICKING_MODE, allow extra fragments up to the picking padding distance
  #ifdef PICKING_MODE
    if (context.sdf > u_pickingPadding * v_pixelToUV + context.aaWidth) discard;
  #else
    if (context.sdf > context.aaWidth) discard;
  #endif

  // 3. Apply layers sequentially with "over" compositing
  vec4 color = vec4(0.0);

`).concat(r,`

  #ifdef PICKING_MODE
    // Picking pass: output node ID for pixels within the picking area.
    if (context.sdf > u_pickingPadding * v_pixelToUV) discard;
    fragColor = v_id;
  #else
`).concat(e?`    // Visual pass: apply antialiasing at shape boundary, node opacity once
    // smoothstep provides smooth transition from opaque to transparent
    float alpha = smoothstep(context.aaWidth, -context.aaWidth, context.sdf) * v_opacity;`:`    // Visual pass: hard-edged (no anti-aliasing gradient) shape boundary, node opacity applied once
    float alpha = (context.sdf < 0.0 ? 1.0 : 0.0) * v_opacity;`,`
    // Mix with transparent to fade both color AND alpha together (avoids bright halo)
    fragColor = mix(vec4(0.0), color, alpha);
  #endif
}
`);return h}function xu(a,n){var t=new Set;return t.add("u_matrix"),t.add("u_sizeRatio"),t.add("u_correctionRatio"),t.add("u_cameraAngle"),t.add("u_pickingPadding"),t.add("u_nodeDataTexture"),t.add("u_nodeDataTextureWidth"),t.add("u_minNodeSize"),t.add("u_layerAttributeTexture"),t.add("u_layerAttributeTextureWidth"),t.add("u_layerAttributeTexelsPerNode"),a.forEach(function(e){e.uniforms.forEach(function(r){return t.add(r.name)})}),n.forEach(function(e){e.uniforms.forEach(function(r){return t.add(r.name)})}),Array.from(t)}function _u(a){var n=WebGL2RenderingContext,t=n.UNSIGNED_BYTE,e=n.FLOAT;return[{name:"a_nodeIndex",size:1,type:e},{name:"a_id",size:4,type:t,normalized:!0},{name:"a_opacity",size:1,type:e}]}function bo(a){var n=a.shapes,t=a.layers,e=a.shapeGlobalIds,r=a.antialias,i=r===void 0?!0:r;return{vertexShader:yu(n,t),fragmentShader:bu(n,t,e,i),uniforms:xu(n,t),attributes:_u()}}function Mo(a,n,t){var e=on(a,n),r=e.specs;return Object.keys(r).map(function(i){return"flat ".concat(t," ").concat(r[i].size===1?"float":"vec".concat(r[i].size)," v_").concat(i,";")}).join(`
`)}function Tu(a){var n,t,e=a.shapes,r=a.layers,i=a.shapeGlobalIds,o=tn(on(e,r),{varPrefix:"nodeAttr",baseTexelExpr:"nodeIdx * u_layerAttributeTexelsPerNode",textureWidthUniform:"u_layerAttributeTextureWidth",textureSamplerUniform:"u_layerAttributeTexture"}),s=e.length===1?"float inradiusFactor = ".concat(Ge((n=e[0].inradiusFactor)!==null&&n!==void 0?n:1),";"):"float inradiusFactor = ".concat(Ge((t=e[0].inradiusFactor)!==null&&t!==void 0?t:1),`;
  switch (int(shapeId)) {
`).concat(e.map(function(d,u){var c,f=i?i[u]:u;return"    case ".concat(f,": inradiusFactor = ").concat(Ge((c=d.inradiusFactor)!==null&&c!==void 0?c:1),"; break;")}).join(`
`),`
    default: break;
  }`),l=`#version 300 es

in float a_nodeIndex;
in float a_labelWidth;
in float a_labelHeight;
in float a_textHeight;
in float a_positionMode;
in float a_labelAngle;
in vec4 a_backdropColor;
in vec4 a_backdropShadowColor;
in float a_backdropShadowBlur;
in float a_backdropPadding;
in vec4 a_backdropBorderColor;
in vec4 a_backdropExtra; // [borderWidth, cornerRadius, labelPadding, area]
in vec2 a_labelBoxOffset;
in vec2 a_quadCorner;

uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
uniform vec2 u_resolution;
uniform float u_pixelRatio;
uniform float u_labelMargin;
uniform float u_zoomLabelSizeRatio;
uniform float u_labelPixelSnapping;
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_nodeFrameTexture;
uniform int u_nodeFrameTextureWidth;
uniform sampler2D u_layerAttributeTexture;
uniform int u_layerAttributeTextureWidth;
uniform int u_layerAttributeTexelsPerNode;

out vec2 v_uv;
out vec2 v_nodeCenter;
out float v_nodeRadius;
out vec2 v_labelCenter;
out vec2 v_labelHalfSize;
out float v_aaWidth;
out float v_shapeId;
out float v_nodeRotation;
out float v_labelAngle;
out vec4 v_backdropColor;
out vec4 v_backdropShadowColor;
out float v_backdropShadowBlur;
out float v_backdropPadding;
out vec4 v_backdropBorderColor;
out float v_backdropBorderWidth;
out float v_backdropCornerRadius;
out float v_backdropArea;
`.concat(Mo(e,r,"out"),`

`).concat(pt,`
`).concat(Mt,`
`).concat(rn,`

void main() {
  int nodeIdx = int(a_nodeIndex);
`).concat(o.fetchCode,`
`).concat(o.varyingAssignments,`

  // Node data: (x, y, size, shapeId). shapeId (global) is forwarded to the
  // fragment shader, which keeps the shape SDF for the outline.
  vec4 nodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  vec2 nodePosition = nodeData.xy;
  float nodeSize = nodeData.z;
  float shapeId = nodeData.w;

  // Per-node rotation alignment (0 = viewport, 1 = graph). nodeRotation drives
  // the fragment's shape outline; labelRotation turns the label box with camera.
  vec4 nodeFlags = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  float nodeRotation = nodeFlags.r;
  float labelRotation = nodeFlags.g;
  v_nodeRotation = nodeRotation;

  `).concat(Lo,`
  // CSS pixel attributes are multiplied by u_pixelRatio to match nodeRadiusPixels,
  // which is already in physical pixels (nodeRadiusNDC * u_resolution.x / 2.0).
  float padding = a_backdropPadding * u_pixelRatio;
  float shadowBlur = a_backdropShadowBlur * u_pixelRatio;
  // Unpack a_backdropExtra: [borderWidth, cornerRadius, labelPadding, area]
  float borderWidth = a_backdropExtra.x * u_pixelRatio;
  float cornerRadius = a_backdropExtra.y * u_pixelRatio;
  float labelPad = a_backdropExtra.z * u_pixelRatio;
  float backdropArea = a_backdropExtra.w;
  // Use 2x shadowBlur so the Gaussian fully decays before the quad edge
  float totalExpansion = shadowBlur * 2.0 + borderWidth;
  float enlargedRadius = nodeRadiusPixels + padding;

  // Circumscribed radius for the quad bounds. Non-circular shapes reach past
  // their inradius out to their circumradius (= enlargedRadius / inradiusFactor),
  // in any direction once rotated. The axis-aligned quad must contain that, or
  // the fill/shadow gets clipped (square corners, triangle tip, etc.).
  `).concat(s,`
  float boundRadius = enlargedRadius / inradiusFactor;

  // Apply zoom-dependent label size scaling
  float zoomScale = u_zoomLabelSizeRatio;
  float labelW = a_labelWidth * zoomScale * u_pixelRatio;
  float labelH = a_labelHeight * zoomScale * u_pixelRatio;
  float labelMargin = u_labelMargin * zoomScale * u_pixelRatio;

  // Only apply labelPad when a label is actually present
  float effectiveLabelPad = labelW > 0.0 ? labelPad : 0.0;
  vec2 labelHalfSize = vec2(labelW * 0.5 + effectiveLabelPad, labelH * 0.5 + effectiveLabelPad);
  vec2 labelOffset = vec2(0.0);

  // Effective label angle: intrinsic angle plus the camera angle when the label
  // is graph-aligned, so the box orbits the node in lockstep with the frame-pass.
  float labelAngle = a_labelAngle - labelRotation * u_cameraAngle;
  float la_c = cos(labelAngle);
  float la_s = sin(labelAngle);
  mat2 labelRotMat = mat2(la_c, -la_s, la_s, la_c);

  vec3 nodeClip = u_matrix * vec3(nodePosition, 1.0);
  vec2 snapDelta = vec2(0.0);

  if (labelW > 0.0) {
    // labelW > 0.0 means this node's label is displayed, so the frame-pass wrote
    // its edge distance this frame.
    float edgeDistPixels = nodeRadiusPixels * readFrameTexel(u_nodeFrameTexture, u_nodeFrameTextureWidth, nodeIdx).r;
    // labelMargin matches the label shader's margin (gap from node edge to text)
    float labelStart = edgeDistPixels + labelMargin;
    // Above/below center on the actual glyph height, not the font line box, so
    // the box stays aligned with the rendered text (matches labelBoxCenter()).
    float textHalf = a_textHeight * zoomScale * u_pixelRatio * 0.5;

    // Snap node center to pixel grid so label/backdrop/attachment move as a unit
    vec2 nodeScreen = vec2(
      (nodeClip.x + 1.0) * u_resolution.x,
      (1.0 - nodeClip.y) * u_resolution.y
    ) * 0.5;
    snapDelta = (round(nodeScreen) - nodeScreen) * u_labelPixelSnapping;

    if (a_positionMode < 0.5) {
      // Right: box spans from node center to text end + padding
      float boxRightEdge = labelStart + labelW + labelPad;
      labelOffset = vec2(boxRightEdge * 0.5, 0.0);
      labelHalfSize.x = boxRightEdge * 0.5;
    } else if (a_positionMode < 1.5) {
      // Left: mirror of right
      float boxLeftEdge = labelStart + labelW + labelPad;
      labelOffset = vec2(-boxLeftEdge * 0.5, 0.0);
      labelHalfSize.x = boxLeftEdge * 0.5;
    } else if (a_positionMode < 2.5) {
      // Above: text bottom at labelStart, centered horizontally
      labelOffset = vec2(0.0, -(labelStart + textHalf));
    } else if (a_positionMode < 3.5) {
      // Below: text top at labelStart, centered horizontally
      labelOffset = vec2(0.0, labelStart + textHalf);
    }
    // over (>=4): labelOffset stays (0,0) — text centered on the node.

    // The attachment-cover shift is in label space (like the attachment itself),
    // so rotate it together with the position offset — otherwise the box drifts
    // off the attachment as the label angle grows.
    labelOffset = labelRotMat * (labelOffset + a_labelBoxOffset * zoomScale * u_pixelRatio);
  }

  // For node-only mode, zero out label dimensions
  if (backdropArea > 0.5 && backdropArea < 1.5) {
    labelHalfSize = vec2(0.0);
    labelOffset = vec2(0.0);
  }

  vec2 minBound, maxBound;

  bool hasLabelBounds = labelW > 0.0 && (backdropArea > 1.5 || backdropArea < 0.5);

  if (hasLabelBounds) {
    // Union with label bounds (area=both) or label-only bounds (area=label)
    vec2 labelMin, labelMax;

    if (a_labelAngle != 0.0) {
      vec2 corner1 = labelOffset + labelRotMat * vec2(-labelHalfSize.x, -labelHalfSize.y);
      vec2 corner2 = labelOffset + labelRotMat * vec2(labelHalfSize.x, -labelHalfSize.y);
      vec2 corner3 = labelOffset + labelRotMat * vec2(labelHalfSize.x, labelHalfSize.y);
      vec2 corner4 = labelOffset + labelRotMat * vec2(-labelHalfSize.x, labelHalfSize.y);
      labelMin = min(min(corner1, corner2), min(corner3, corner4));
      labelMax = max(max(corner1, corner2), max(corner3, corner4));
    } else {
      labelMin = labelOffset - labelHalfSize;
      labelMax = labelOffset + labelHalfSize;
    }

    if (backdropArea > 1.5) {
      // Label-only: bounds from label rect only
      minBound = labelMin - totalExpansion;
      maxBound = labelMax + totalExpansion;
    } else {
      // Both: union of node + label
      minBound = min(-vec2(boundRadius), labelMin) - totalExpansion;
      maxBound = max(vec2(boundRadius), labelMax) + totalExpansion;
    }
  } else {
    // Node-only or no visible label
    float totalRadius = boundRadius + totalExpansion;
    minBound = -vec2(totalRadius);
    maxBound = vec2(totalRadius);
  }

  vec2 quadSize = maxBound - minBound;
  vec2 quadCenter = (minBound + maxBound) * 0.5;

  vec2 localPos = quadCenter + a_quadCorner * quadSize * 0.5 + snapDelta;
  vec2 ndcOffset = localPos * 2.0 / u_resolution;
  ndcOffset.y = -ndcOffset.y;

  gl_Position = vec4(nodeClip.xy + ndcOffset, 0.0, 1.0);

  v_uv = localPos;
  v_nodeCenter = vec2(0.0);
  v_nodeRadius = nodeRadiusPixels;
  v_labelCenter = labelOffset;
  v_labelHalfSize = labelHalfSize;
  v_aaWidth = 1.0;
  v_shapeId = shapeId;
  v_labelAngle = labelAngle;
  v_backdropColor = a_backdropColor;
  v_backdropShadowColor = a_backdropShadowColor;
  v_backdropShadowBlur = a_backdropShadowBlur;
  v_backdropPadding = a_backdropPadding;
  v_backdropBorderColor = a_backdropBorderColor;
  v_backdropBorderWidth = borderWidth;
  v_backdropCornerRadius = cornerRadius;
  v_backdropArea = backdropArea;
}
`);return l}function Su(a){var n=a.shapes,t=a.layers,e=a.shapeGlobalIds,r=mr(n),i=Ln(n).map(function(f){return"uniform ".concat(f.type," ").concat(f.name,";")}).join(`
`),o=function(h){return Ta(h,"nodeUV","1.0")},s;if(n.length===1)s="float nodeSdfNormalized = ".concat(o(n[0]),";");else{var l=n.map(function(f,h){var v=e?e[h]:h;return"    case ".concat(v,": nodeSdfNormalized = ").concat(o(f),"; break;")}).join(`
`),d=o(n[0]);s=`float nodeSdfNormalized;
  int shapeId = int(v_shapeId);
  switch (shapeId) {
`.concat(l,`
    default: nodeSdfNormalized = `).concat(d,`;
  }`)}var u=`float effectiveRadius = max(enlargedRadius - cornerRadius, 0.01);
  float ca = u_cameraAngle * v_nodeRotation;
  float ca_c = cos(ca);
  float ca_s = sin(ca);
  vec2 rotatedScreenUV = mat2(ca_c, -ca_s, ca_s, ca_c) * screenUV;
  vec2 nodeUV = vec2(rotatedScreenUV.x, -rotatedScreenUV.y) / effectiveRadius;`,c=`#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_nodeCenter;
in float v_nodeRadius;
in vec2 v_labelCenter;
in vec2 v_labelHalfSize;
in float v_aaWidth;
in float v_shapeId;
in float v_nodeRotation;
in float v_labelAngle;
in vec4 v_backdropColor;
in vec4 v_backdropShadowColor;
in float v_backdropShadowBlur;
in float v_backdropPadding;
in vec4 v_backdropBorderColor;
in float v_backdropBorderWidth;
in float v_backdropCornerRadius;
in float v_backdropArea;
`.concat(Mo(n,t,"in"),`

uniform float u_cameraAngle;
`).concat(i,`

layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragPicking;

`).concat(r,`
`).concat(iu,`
`).concat(ou,`
`).concat(su,`
`).concat(lu,`

void main() {
  vec4 backdropColor = v_backdropColor;
  vec4 shadowColor = v_backdropShadowColor;
  float shadowBlur = v_backdropShadowBlur;
  float padding = v_backdropPadding;
  vec4 borderColor = v_backdropBorderColor;
  float borderWidth = v_backdropBorderWidth;
  float cornerRadius = v_backdropCornerRadius;

  float enlargedRadius = v_nodeRadius + padding;
  vec2 screenUV = v_uv - v_nodeCenter;
  `).concat(u,`

  // Query the correct shape SDF based on shapeId
  `).concat(s,`
  float nodeSdfPixels = nodeSdfNormalized * effectiveRadius - cornerRadius;

  // Label SDF with optional corner radius and rotation
  float labelSdfPixels;
  if (v_labelHalfSize.x > 0.0) {
    vec2 labelP = v_uv - v_labelCenter;
    labelSdfPixels = sdfRoundedRotatedBox(labelP, v_labelHalfSize, v_labelAngle, cornerRadius);
  } else {
    labelSdfPixels = 10000.0;
  }

  // Select area: 0=both, 1=node, 2=label
  float combinedSdf;
  if (v_backdropArea > 1.5) {
    combinedSdf = labelSdfPixels;
  } else if (v_backdropArea > 0.5) {
    combinedSdf = nodeSdfPixels;
  } else {
    combinedSdf = min(nodeSdfPixels, labelSdfPixels);
  }

  // Fill + border composite
  float outerEdge = smoothstep(v_aaWidth, -v_aaWidth, combinedSdf);
  vec4 background;
  if (borderWidth > 0.5) {
    float innerEdge = smoothstep(v_aaWidth, -v_aaWidth, combinedSdf + borderWidth);
    float fillAlpha = innerEdge * backdropColor.a;
    vec4 fill = vec4(backdropColor.rgb * fillAlpha, fillAlpha);
    float borderAlpha = (outerEdge - innerEdge) * borderColor.a;
    vec4 border = vec4(borderColor.rgb * borderAlpha, borderAlpha);
    background = fill + border * (1.0 - fill.a);
  } else {
    float fillAlpha = outerEdge * backdropColor.a;
    background = vec4(backdropColor.rgb * fillAlpha, fillAlpha);
  }

  // Gaussian-like shadow falloff (mimics canvas shadowBlur)
  vec4 shadow = vec4(0.0);
  float sigma = shadowBlur / 2.5;
  if (sigma > 0.001) {
    float shadowDist = max(0.0, combinedSdf);
    float shadowAlpha = exp(-(shadowDist * shadowDist) / (2.0 * sigma * sigma)) * shadowColor.a;
    shadow = vec4(shadowColor.rgb * shadowAlpha, shadowAlpha);
  }

  fragColor = background + shadow * (1.0 - background.a);
  fragPicking = vec4(0.0);
}
`);return c}function Eu(a){var n=["u_matrix","u_sizeRatio","u_correctionRatio","u_cameraAngle","u_resolution","u_pixelRatio","u_labelMargin","u_zoomLabelSizeRatio","u_labelPixelSnapping","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_nodeFrameTexture","u_nodeFrameTextureWidth","u_layerAttributeTexture","u_layerAttributeTextureWidth","u_layerAttributeTexelsPerNode"],t=V(Ln(a)),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;n.includes(r.name)||n.push(r.name)}}catch(i){t.e(i)}finally{t.f()}return n}function wu(a){return{vertexShader:Tu(a),fragmentShader:Su(a),uniforms:Eu(a.shapes)}}function Au(a,n,t,e){var r,i,o=e.label,s=o===void 0?{}:o,l=e.shapes,d=e.layers,u=e.getAttributeTexture,c=e.shapeGlobalIds;if(l.length===0)throw new Error("createBackdropProgram: at least one shape must be provided in 'shapes'");var f=(r=s.margin)!==null&&r!==void 0?r:5,h=(i=s.zoomToLabelSizeRatioFunction)!==null&&i!==void 0?i:function(){return 1},v={shapes:l,layers:d,shapeGlobalIds:c},g=wu(v),m=(function(p){function y(){var x;ye(this,y);for(var S=arguments.length,_=new Array(S),T=0;T<S;T++)_[T]=arguments[T];return x=Fe(this,y,re(_)),E(x,"totalBackdropCount",0),E(x,"bufferCapacity",0),x}return Ie(y,p),be(y,[{key:"getDefinition",value:function(){var S=WebGL2RenderingContext,_=S.FLOAT,T=S.TRIANGLE_STRIP;return{VERTICES:4,VERTEX_SHADER_SOURCE:g.vertexShader,FRAGMENT_SHADER_SOURCE:g.fragmentShader,METHOD:T,UNIFORMS:g.uniforms,ATTRIBUTES:[{name:"a_nodeIndex",size:1,type:_},{name:"a_labelWidth",size:1,type:_},{name:"a_labelHeight",size:1,type:_},{name:"a_textHeight",size:1,type:_},{name:"a_positionMode",size:1,type:_},{name:"a_labelAngle",size:1,type:_},{name:"a_backdropColor",size:4,type:_},{name:"a_backdropShadowColor",size:4,type:_},{name:"a_backdropShadowBlur",size:1,type:_},{name:"a_backdropPadding",size:1,type:_},{name:"a_backdropBorderColor",size:4,type:_},{name:"a_backdropExtra",size:4,type:_},{name:"a_labelBoxOffset",size:2,type:_}],CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:_}],CONSTANT_DATA:[[-1,-1],[1,-1],[-1,1],[1,1]]}}},{key:"processBackdrop",value:function(S,_){var T=this.floats,C=this.STRIDE,D=S*C;T[D++]=_.nodeIndex,T[D++]=_.labelWidth,T[D++]=_.labelHeight,T[D++]=_.textHeight,T[D++]=nn[_.position],T[D++]=_.labelAngle,T[D++]=_.backdropColor[0],T[D++]=_.backdropColor[1],T[D++]=_.backdropColor[2],T[D++]=_.backdropColor[3],T[D++]=_.backdropShadowColor[0],T[D++]=_.backdropShadowColor[1],T[D++]=_.backdropShadowColor[2],T[D++]=_.backdropShadowColor[3],T[D++]=_.backdropShadowBlur,T[D++]=_.backdropPadding,T[D++]=_.backdropBorderColor[0],T[D++]=_.backdropBorderColor[1],T[D++]=_.backdropBorderColor[2],T[D++]=_.backdropBorderColor[3],T[D++]=_.backdropBorderWidth,T[D++]=_.backdropCornerRadius,T[D++]=_.backdropLabelPadding,T[D++]=_.backdropArea,T[D++]=_.labelBoxOffset[0],T[D++]=_.labelBoxOffset[1]}},{key:"setUniforms",value:function(S,_){var T=_.gl,C=_.uniformLocations;T.uniformMatrix3fv(C.u_matrix,!1,S.matrix),T.uniform1f(C.u_sizeRatio,S.sizeRatio),T.uniform1f(C.u_correctionRatio,S.correctionRatio),T.uniform1f(C.u_cameraAngle,S.cameraAngle),T.uniform2f(C.u_resolution,S.width*S.pixelRatio,S.height*S.pixelRatio),T.uniform1f(C.u_pixelRatio,S.pixelRatio),T.uniform1f(C.u_labelMargin,y.labelMargin),T.uniform1f(C.u_zoomLabelSizeRatio,1/h(S.zoomRatio)),T.uniform1f(C.u_labelPixelSnapping,S.labelPixelSnapping),T.uniform1i(C.u_nodeDataTexture,S.nodeDataTextureUnit),T.uniform1i(C.u_nodeDataTextureWidth,S.nodeDataTextureWidth),T.uniform1f(C.u_minNodeSize,S.minNodeSize*S.sizeRatio),T.uniform1i(C.u_nodeFrameTexture,S.nodeFrameTextureUnit),T.uniform1i(C.u_nodeFrameTextureWidth,S.nodeFrameTextureWidth);var D=u();C.u_layerAttributeTexture&&D&&(D.bind(_t),T.uniform1i(C.u_layerAttributeTexture,_t),T.uniform1i(C.u_layerAttributeTextureWidth,D.getTextureWidth()),T.uniform1i(C.u_layerAttributeTexelsPerNode,D.getTexelsPerItem()));var P=V(Ln(l)),k;try{for(P.s();!(k=P.n()).done;){var I=k.value;this.setTypedUniform(I,_)}}catch(L){P.e(L)}finally{P.f()}}},{key:"hasNothingToRender",value:function(){return this.totalBackdropCount===0}},{key:"drawWebGL",value:function(S,_){var T=_.gl;this.totalBackdropCount!==0&&(this.isInstanced?T.drawArraysInstanced(S,0,this.VERTICES,this.totalBackdropCount):T.drawArrays(S,0,this.totalBackdropCount*this.VERTICES))}},{key:"reallocate",value:function(S){this.totalBackdropCount=S,S>this.bufferCapacity&&(this.bufferCapacity=Math.max(S,Math.ceil(this.bufferCapacity*1.5)||10),Be(y,"reallocate",this,3)([this.bufferCapacity]))}}])})(Gt);return E(m,"labelMargin",f),new m(a,n,t)}var Go=(function(a){function n(){var t;ye(this,n);for(var e=arguments.length,r=new Array(e),i=0;i<e;i++)r[i]=arguments[i];return t=Fe(this,n,re(r)),E(t,"totalCharacterCount",0),E(t,"bufferCapacity",0),t}return Ie(n,a),be(n,[{key:"processLabel",value:function(e,r,i){if(i.hidden||!i.text)return 0;for(var o=i.text,s=o.length,l=0;l<s;l++){var d=o[l];this.processCharacter(r+l,i,d,l)}return s}},{key:"hasNothingToRender",value:function(){return this.totalCharacterCount===0}},{key:"drawWebGL",value:function(e,r){var i=r.gl;this.totalCharacterCount!==0&&(this.isInstanced?i.drawArraysInstanced(e,0,this.VERTICES,this.totalCharacterCount):i.drawArrays(e,0,this.totalCharacterCount*this.VERTICES))}},{key:"reallocate",value:function(e){this.totalCharacterCount=e,e>this.bufferCapacity&&(this.bufferCapacity=Math.max(e,Math.ceil(this.bufferCapacity*1.5)||1e3),Be(n,"reallocate",this,3)([this.bufferCapacity]))}}])})(Gt);function Du(){var a=`#version 300 es

in float a_nodeIndex;
in vec4 a_id;
in vec4 a_color;
in float a_labelWidth;
in float a_labelHeight;
in float a_textHeight;
in float a_positionMode;
in float a_labelAngle;
in float a_padding;
in vec2 a_quadCorner;

uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
uniform vec2 u_resolution;
uniform float u_pixelRatio;
uniform float u_labelMargin;
uniform float u_zoomLabelSizeRatio;
uniform float u_labelPixelSnapping;
uniform float u_pickingPadding;
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_nodeFrameTexture;
uniform int u_nodeFrameTextureWidth;

out vec4 v_id;
out vec4 v_color;

`.concat(pt,`
`).concat(Mt,`
`).concat(rn,`
`).concat(Fo,`

void main() {
  int nodeIdx = int(a_nodeIndex);

  // Node data: (x, y, size, shapeId).
  vec4 nodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  vec2 nodePosition = nodeData.xy;
  float nodeSize = nodeData.z;

  // Shape-aware edge distance, read once from the shared frame texture.
  float edgeDist = readFrameTexel(u_nodeFrameTexture, u_nodeFrameTextureWidth, nodeIdx).r;

  // Per-node label rotation alignment: 0 = viewport, 1 = label turns with camera.
  float labelRotation = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx).g;

  `).concat(Lo,`

  float zoomScale = u_zoomLabelSizeRatio;
  float labelW = a_labelWidth * zoomScale * u_pixelRatio;
  float labelH = a_labelHeight * zoomScale * u_pixelRatio;
  float labelMargin = u_labelMargin * zoomScale * u_pixelRatio;
#ifdef PICKING_MODE
  float padding = u_pickingPadding * u_pixelRatio;
#else
  float padding = a_padding * u_pixelRatio;
#endif

  if (labelW <= 0.0) {
    gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
    v_id = vec4(0.0);
    v_color = vec4(0.0);
    return;
  }

  vec2 labelHalfSize = vec2(labelW * 0.5 + padding, labelH * 0.5 + padding);
  vec2 labelOffset = vec2(0.0);

  // Graph-aligned labels add the camera angle so the rect orbits with the text.
  float labelAngle = a_labelAngle - labelRotation * u_cameraAngle;
  float la_c = cos(labelAngle);
  float la_s = sin(labelAngle);
  mat2 labelRotMat = mat2(la_c, -la_s, la_s, la_c);

  vec3 nodeClip = u_matrix * vec3(nodePosition, 1.0);
  vec2 nodeScreen = vec2(
    (nodeClip.x + 1.0) * u_resolution.x,
    (1.0 - nodeClip.y) * u_resolution.y
  ) * 0.5;
  vec2 snapDelta = (round(nodeScreen) - nodeScreen) * u_labelPixelSnapping;

  if (a_positionMode < 4.0) {
    float labelStart = nodeRadiusPixels * edgeDist + labelMargin;
    float textHalf = a_textHeight * zoomScale * u_pixelRatio * 0.5;
    // Box center uses the text half-size; the padding expands the quad below.
    labelOffset = labelRotMat * labelBoxCenter(a_positionMode, labelStart, vec2(labelW * 0.5, labelH * 0.5), textHalf);
  }

  // Rotate the rect with the label so it stays aligned with the (rotated) text.
  vec2 localPos = labelOffset + labelRotMat * (a_quadCorner * labelHalfSize);
  vec2 ndcOffset = (localPos + snapDelta) * 2.0 / u_resolution;
  ndcOffset.y = -ndcOffset.y;

  gl_Position = vec4(nodeClip.xy + ndcOffset, 0.0, 1.0);
  v_id = a_id;
  v_color = a_color;
}
`);return a}var Ru=`#version 300 es
precision highp float;

in vec4 v_id;
in vec4 v_color;

out vec4 fragColor;

void main() {
  #ifdef PICKING_MODE
    fragColor = v_id;
  #else
    if (v_color.a <= 0.0) discard;
    // v_color is non-premultiplied RGBA (0-1); convert to premultiplied for blending
    fragColor = vec4(v_color.rgb * v_color.a, v_color.a);
  #endif
}
`;function Cu(a,n,t,e){var r,i,o=e.label,s=o===void 0?{}:o,l=(r=s.margin)!==null&&r!==void 0?r:an,d=(i=s.zoomToLabelSizeRatioFunction)!==null&&i!==void 0?i:function(){return 1},u=Du(),c=(function(f){function h(){var v;ye(this,h);for(var g=arguments.length,m=new Array(g),p=0;p<g;p++)m[p]=arguments[p];return v=Fe(this,h,re(m)),E(v,"totalCount",0),E(v,"bufferCapacity",0),v}return Ie(h,f),be(h,[{key:"getDefinition",value:function(){var g=WebGL2RenderingContext,m=g.FLOAT,p=g.UNSIGNED_BYTE,y=g.TRIANGLE_STRIP;return{VERTICES:4,VERTEX_SHADER_SOURCE:u,FRAGMENT_SHADER_SOURCE:Ru,METHOD:y,UNIFORMS:["u_matrix","u_sizeRatio","u_correctionRatio","u_cameraAngle","u_resolution","u_pixelRatio","u_labelMargin","u_zoomLabelSizeRatio","u_labelPixelSnapping","u_pickingPadding","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_nodeFrameTexture","u_nodeFrameTextureWidth"],ATTRIBUTES:[{name:"a_nodeIndex",size:1,type:m},{name:"a_id",size:4,type:p,normalized:!0},{name:"a_color",size:4,type:p,normalized:!0},{name:"a_labelWidth",size:1,type:m},{name:"a_labelHeight",size:1,type:m},{name:"a_textHeight",size:1,type:m},{name:"a_positionMode",size:1,type:m},{name:"a_labelAngle",size:1,type:m},{name:"a_padding",size:1,type:m}],CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:m}],CONSTANT_DATA:[[-1,-1],[1,-1],[-1,1],[1,1]]}}},{key:"processLabelBackground",value:function(g,m){var p=this.floats,y=this.ints,x=g*this.STRIDE;p[x++]=m.nodeIndex,y[x++]=m.id,p[x++]=m.color,p[x++]=m.labelWidth,p[x++]=m.labelHeight,p[x++]=m.textHeight,p[x++]=m.positionMode,p[x++]=m.labelAngle,p[x++]=m.padding}},{key:"setUniforms",value:function(g,m){var p=m.gl,y=m.uniformLocations;p.uniformMatrix3fv(y.u_matrix,!1,g.matrix),p.uniform1f(y.u_sizeRatio,g.sizeRatio),p.uniform1f(y.u_correctionRatio,g.correctionRatio),p.uniform1f(y.u_cameraAngle,g.cameraAngle),p.uniform2f(y.u_resolution,g.width*g.pixelRatio,g.height*g.pixelRatio),p.uniform1f(y.u_pixelRatio,g.pixelRatio),p.uniform1f(y.u_labelMargin,h.labelMargin),p.uniform1f(y.u_zoomLabelSizeRatio,1/d(g.zoomRatio)),p.uniform1f(y.u_labelPixelSnapping,g.labelPixelSnapping),p.uniform1f(y.u_pickingPadding,g.labelPickingPadding),p.uniform1i(y.u_nodeDataTexture,g.nodeDataTextureUnit),p.uniform1i(y.u_nodeDataTextureWidth,g.nodeDataTextureWidth),p.uniform1f(y.u_minNodeSize,g.minNodeSize*g.sizeRatio),p.uniform1i(y.u_nodeFrameTexture,g.nodeFrameTextureUnit),p.uniform1i(y.u_nodeFrameTextureWidth,g.nodeFrameTextureWidth)}},{key:"hasNothingToRender",value:function(){return this.totalCount===0}},{key:"drawWebGL",value:function(g,m){var p=m.gl;this.totalCount!==0&&p.drawArraysInstanced(p.TRIANGLE_STRIP,0,this.VERTICES,this.totalCount)}},{key:"reallocate",value:function(g){this.totalCount=g,g>this.bufferCapacity&&(this.bufferCapacity=Math.max(g,Math.ceil(this.bufferCapacity*1.5)||10),Be(h,"reallocate",this,3)([this.bufferCapacity]))}}])})(Gt);return E(c,"labelMargin",l),new c(a,n,t)}var lt={fontSize:64,buffer:8,radius:24,cutoff:.25,maxTextureSize:2048,debounceTimeout:100},An=2,Rn=1e20;function ku(a,n,t,e,r){var i=a+r*4,o=document.createElement("canvas");o.width=i,o.height=i;var s=o.getContext("2d",{willReadFrequently:!0});return s.font="".concat(e," ").concat(t," ").concat(a,"px ").concat(n),s.textBaseline="alphabetic",s.textAlign="left",s.fillStyle="black",{ctx:s,canvasSize:i,gridOuter:new Float64Array(i*i),gridInner:new Float64Array(i*i),f:new Float64Array(i),z:new Float64Array(i+1),v:new Uint16Array(i)}}function Lu(a,n,t,e,r){var i=a.ctx,o=a.canvasSize,s=i.measureText(n),l=s.width,d=s.actualBoundingBoxAscent,u=s.actualBoundingBoxDescent,c=s.actualBoundingBoxLeft,f=s.actualBoundingBoxRight,h=Math.ceil(d),v=Math.ceil(c),g=Math.max(0,Math.min(o-t,Math.ceil(c)+Math.ceil(f))),m=Math.min(o-t,h+Math.ceil(u)),p=g+2*t,y=m+2*t,x=Math.max(p*y,0),S=new Uint8ClampedArray(x),_={data:S,width:p,height:y,glyphWidth:g,glyphHeight:m,glyphTop:h,glyphLeft:v,glyphAdvance:l};if(g===0||m===0)return _;var T=a.gridInner,C=a.gridOuter;i.clearRect(t,t,g,m),i.fillText(n,t+v,t+h);var D=i.getImageData(t,t,g,m);C.fill(Rn,0,x),T.fill(0,0,x);for(var P=0;P<m;P++)for(var k=0;k<g;k++){var I=D.data[4*(P*g+k)+3]/255;if(I!==0){var L=(P+t)*p+k+t;if(I===1)C[L]=0,T[L]=Rn;else{var G=.5-I;C[L]=G>0?G*G:0,T[L]=G<0?G*G:0}}}xo(C,0,0,p,y,p,a.f,a.v,a.z),xo(T,t,t,g,m,p,a.f,a.v,a.z);for(var A=0;A<x;A++){var R=Math.sqrt(C[A])-Math.sqrt(T[A]);S[A]=Math.round(255-255*(R/e+r))}return _}function xo(a,n,t,e,r,i,o,s,l){for(var d=n;d<n+e;d++)_o(a,t*i+d,i,r,o,s,l);for(var u=t;u<t+r;u++)_o(a,u*i+n,1,e,o,s,l)}function _o(a,n,t,e,r,i,o){i[0]=0,o[0]=-Rn,o[1]=Rn,r[0]=a[n];for(var s=1,l=0,d=0;s<e;s++){r[s]=a[n+s*t];var u=s*s;do{var c=i[l];d=(r[s]-r[c]+u-c*c)/(s-c)/2}while(d<=o[l]&&--l>-1);l++,i[l]=s,o[l]=d,o[l+1]=Rn}for(var f=0,h=0;f<e;f++){for(;o[h+1]<f;)h++;var v=i[h],g=f-v;a[n+f*t]=r[v]+g*g}}var Nt=(function(a){function n(){var t,e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{};return ye(this,n),t=Fe(this,n),E(t,"fonts",new Map),E(t,"textures",[]),E(t,"cursor",{x:0,y:0,rowHeight:0,atlasIndex:0}),E(t,"pendingGlyphs",[]),E(t,"debounceTimer",null),t.options=q(q({},lt),e),t.canvas=document.createElement("canvas"),t.canvas.width=t.options.maxTextureSize,t.canvas.height=t.options.maxTextureSize,t.ctx=t.canvas.getContext("2d",{willReadFrequently:!0}),t.measureCanvas=document.createElement("canvas"),t.measureCtx=t.measureCanvas.getContext("2d"),t.textures.push(t.ctx.getImageData(0,0,1,1)),t}return Ie(n,a),be(n,[{key:"getFontKey",value:function(e){return"".concat(e.family,"-").concat(e.weight,"-").concat(e.style)}},{key:"registerFont",value:function(e){var r=this.getFontKey(e);if(this.fonts.has(r))return r;var i=ku(this.options.fontSize,e.family,e.weight,e.style,this.options.buffer);return this.fonts.set(r,{descriptor:e,generator:i,glyphs:new Map}),r}},{key:"ensureGlyphs",value:function(e,r){var i=this.fonts.get(r);if(!i)throw new Error('Font "'.concat(r,'" is not registered. Call registerFont() first.'));var o=!1,s=V(e),l;try{for(s.s();!(l=s.n()).done;){var d=l.value,u=d.codePointAt(0);u!==void 0&&(i.glyphs.has(u)||(this.pendingGlyphs.push({fontKey:r,charCode:u}),o=!0))}}catch(c){s.e(c)}finally{s.f()}o&&this.scheduleTextureGeneration()}},{key:"measureText",value:function(e,r){var i=this.fonts.get(r);if(!i)throw new Error('Font "'.concat(r,'" is not registered.'));var o=i.descriptor,s=o.family,l=o.weight,d=o.style;return this.measureCtx.font="".concat(d," ").concat(l," ").concat(this.options.fontSize,"px ").concat(s),this.measureCtx.measureText(e).width}},{key:"getGlyph",value:function(e,r){var i=this.fonts.get(r);if(i)return i.glyphs.get(e)}},{key:"getTextures",value:function(){return this.textures}},{key:"getFontCount",value:function(){return this.fonts.size}},{key:"getGlyphCount",value:function(){var e=0,r=V(this.fonts.values()),i;try{for(r.s();!(i=r.n()).done;){var o=i.value;e+=o.glyphs.size}}catch(s){r.e(s)}finally{r.f()}return e}},{key:"hasPendingGlyphs",value:function(){return this.pendingGlyphs.length>0}},{key:"flush",value:function(){this.debounceTimer&&(clearTimeout(this.debounceTimer),this.debounceTimer=null),this.generateTextures()}},{key:"destroy",value:function(){this.debounceTimer&&clearTimeout(this.debounceTimer),this.fonts.clear(),this.textures=[],this.pendingGlyphs=[],this.removeAllListeners()}},{key:"scheduleTextureGeneration",value:function(){var e=this;this.debounceTimer===null&&(this.options.debounceTimeout===null?this.generateTextures():this.debounceTimer=setTimeout(function(){e.debounceTimer=null,e.generateTextures()},this.options.debounceTimeout))}},{key:"generateTextures",value:function(){if(this.pendingGlyphs.length!==0){var e=this.options,r=e.maxTextureSize,i=e.buffer,o=e.radius,s=e.cutoff,l=V(this.pendingGlyphs),d;try{for(l.s();!(d=l.n()).done;){var u=d.value,c=u.fontKey,f=u.charCode,h=this.fonts.get(c);if(!(!h||h.glyphs.has(f))){var v=String.fromCodePoint(f),g=Lu(h.generator,v,i,o,s),m=g.width,p=g.height;this.cursor.x+m+An>r&&(this.cursor.x=0,this.cursor.y+=this.cursor.rowHeight+An,this.cursor.rowHeight=0),this.cursor.y+p+An>r&&(this.finalizeCurrentTexture(),this.cursor={x:0,y:0,rowHeight:0,atlasIndex:this.cursor.atlasIndex+1},this.ctx.clearRect(0,0,r,r));for(var y=g.data,x=new Uint8ClampedArray(m*p*4),S=0;S<y.length;S++){var _=S*4;x[_]=255,x[_+1]=255,x[_+2]=255,x[_+3]=y[S]}var T=new ImageData(x,m,p);this.ctx.putImageData(T,this.cursor.x,this.cursor.y);var C={charCode:f,width:g.glyphWidth,height:g.glyphHeight,bearingX:-g.glyphLeft-i,bearingY:g.glyphTop+i,advance:g.glyphAdvance,atlasX:this.cursor.x,atlasY:this.cursor.y,atlasWidth:m,atlasHeight:p,atlasIndex:this.cursor.atlasIndex};h.glyphs.set(f,C),this.cursor.x+=m+An,this.cursor.rowHeight=Math.max(this.cursor.rowHeight,p)}}}catch(D){l.e(D)}finally{l.f()}this.finalizeCurrentTexture(),this.pendingGlyphs=[],this.emit(n.ATLAS_UPDATED_EVENT,{textures:this.textures,glyphCount:this.getGlyphCount()})}}},{key:"finalizeCurrentTexture",value:function(){var e=this.options.maxTextureSize,r=this.cursor.y>0||this.cursor.rowHeight>0,i=Math.min(e,Math.max(this.cursor.x,r?e:1)),o=Math.min(e,this.cursor.y+this.cursor.rowHeight+An),s=this.ctx.getImageData(0,0,i,o);this.cursor.atlasIndex>=this.textures.length?this.textures.push(s):this.textures[this.cursor.atlasIndex]=s}}])})(Ao.EventEmitter);E(Nt,"ATLAS_UPDATED_EVENT","atlasUpdated");function zo(a){var n=a.createTexture();return n?(a.bindTexture(a.TEXTURE_2D_ARRAY,n),a.texParameteri(a.TEXTURE_2D_ARRAY,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D_ARRAY,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D_ARRAY,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D_ARRAY,a.TEXTURE_MAG_FILTER,a.LINEAR),a.bindTexture(a.TEXTURE_2D_ARRAY,null),n):null}function _r(a){var n=1,t=1,e=V(a),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;n=Math.max(n,i.width),t=Math.max(t,i.height)}}catch(o){e.e(o)}finally{e.f()}return[n,t]}function Bo(a,n,t){var e=_r(t),r=Se(e,2),i=r[0],o=r[1];a.bindTexture(a.TEXTURE_2D_ARRAY,n),a.texImage3D(a.TEXTURE_2D_ARRAY,0,a.RGBA,i,o,t.length,0,a.RGBA,a.UNSIGNED_BYTE,null),t.forEach(function(s,l){a.texSubImage3D(a.TEXTURE_2D_ARRAY,0,0,0,l,s.width,s.height,1,a.RGBA,a.UNSIGNED_BYTE,s.data)}),a.bindTexture(a.TEXTURE_2D_ARRAY,null)}var Pu=lt.fontSize;function Fu(){var a=`  // -------------------------------------------------------------------------
  // Step 3: Calculate position offset from the shared edge distance
  // -------------------------------------------------------------------------
  vec2 positionOffset = vec2(0.0);

  if (a_positionMode < 4.0) {
    vec2 screenDir = getLabelDirection(a_positionMode);
    float boundaryDistPixels = nodeRadiusPixels * edgeDist;
    positionOffset = screenDir * (boundaryDistPixels + margin);
  }`,n=`#version 300 es

// ============================================================================
// Attributes
// ============================================================================

// Per-character (instanced)
in float a_nodeIndex;        // Index into node data texture
in vec2 a_charOffset;        // Character offset from label origin (pixels)
in vec2 a_charSize;          // Character dimensions (pixels)
in vec4 a_texCoords;         // Atlas coords: (x, y, width, height) in pixels
in float a_atlasLayer;       // Atlas page holding the glyph
in vec4 a_color;             // Text color (RGBA)
in float a_margin;           // Gap between node edge and label (pixels)
in float a_positionMode;     // Position: 0=right, 1=left, 2=above, 3=below, 4=over
in float a_labelWidth;       // Total label width (pixels)
in float a_labelHeight;      // Label height (pixels)
in float a_verticalCenter;   // Vertical center offset from baseline (pixels)
in float a_textHeight;       // Actual text height: maxAscent + maxDescent (pixels)
in float a_labelAngle;       // Label rotation angle (radians)

// Per-vertex (constant quad corners)
in vec2 a_quadCorner;        // Quad corner: [-1,-1], [1,-1], [-1,1], [1,1]

// ============================================================================
// Uniforms
// ============================================================================

uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
uniform vec2 u_resolution;
uniform vec2 u_atlasSize;
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_nodeFrameTexture;
uniform int u_nodeFrameTextureWidth;
uniform float u_zoomLabelSizeRatio;
uniform float u_labelPixelSnapping;
uniform float u_pixelRatio;

// ============================================================================
// Varyings
// ============================================================================

out vec3 v_texCoord;
out vec4 v_color;
out float v_fontScale;

// ============================================================================
// Constants
// ============================================================================

const float bias = 255.0 / 254.0;
const float ATLAS_FONT_SIZE = `.concat(Ge(Pu),`;

// ============================================================================
// Helper Functions
// ============================================================================

`).concat(pt,`
`).concat(Mt,`
`).concat(rn,`
`).concat(Po,`

// ============================================================================
// Main
// ============================================================================

void main() {
  // -------------------------------------------------------------------------
  // Step 0: Fetch node data + shared edge distance from textures
  // -------------------------------------------------------------------------
  // Node-data texture format: vec4(x, y, size, shapeId)
  // 2D texture layout: texCoord = (index % width, index / width)
  int nodeIdx = int(a_nodeIndex);
  vec4 nodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  vec2 a_anchorPosition = nodeData.xy;
  float a_nodeSize = nodeData.z;

  // Normalized edge distance from the shared frame texture (the frame-pass ran
  // the SDF search once; the label just reads the result).
  float edgeDist = readFrameTexel(u_nodeFrameTexture, u_nodeFrameTextureWidth, nodeIdx).r;

  // Per-node label rotation alignment: 0 = viewport, 1 = label turns with camera.
  float labelRotation = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx).g;

  // Apply zoom-dependent label size scaling
  // Positional values are in CSS pixels; multiply by u_pixelRatio to convert to
  // physical pixels, which is what the NDC conversion (/ u_resolution) expects.
  float zoomScale = u_zoomLabelSizeRatio;
  float margin = a_margin * zoomScale * u_pixelRatio;
  vec2 charOffset = a_charOffset * zoomScale * u_pixelRatio;
  vec2 charSize = a_charSize * zoomScale * u_pixelRatio;
  float labelWidth = a_labelWidth * zoomScale * u_pixelRatio;
  float labelHeight = a_labelHeight * zoomScale;

  // Font scale: ratio of CSS label size to the base atlas font size.
  // Divided by u_pixelRatio because the atlas is generated at ATLAS_FONT_SIZE * pixelRatio,
  // which cancels out the u_pixelRatio in the fragment shader's gamma formula and keeps
  // the anti-aliasing band width consistent across pixel densities.
  v_fontScale = a_labelHeight * zoomScale / (ATLAS_FONT_SIZE * u_pixelRatio);

  // -------------------------------------------------------------------------
  // Step 1: Transform node position to clip space
  // -------------------------------------------------------------------------
  vec3 anchorClip = u_matrix * vec3(a_anchorPosition, 1.0);

  // -------------------------------------------------------------------------
  // Step 2: Convert node size to screen pixels
  // -------------------------------------------------------------------------
  float matrixScaleX = length(vec2(u_matrix[0][0], u_matrix[1][0]));
  float nodeRadiusGraphSpace = a_nodeSize * u_correctionRatio / u_sizeRatio * 2.0;
  float nodeRadiusNDC = nodeRadiusGraphSpace * matrixScaleX;
  float nodeRadiusPixels = nodeRadiusNDC * u_resolution.x / 2.0;

`).concat(a,`

  // -------------------------------------------------------------------------
  // Step 4: Calculate final vertex position
  // -------------------------------------------------------------------------
  vec2 cornerOffset = (a_quadCorner + 1.0) * 0.5;
  vec2 charPixelPos = positionOffset + charOffset + cornerOffset * charSize;

  // Apply text alignment based on position mode
  float verticalCenter = a_verticalCenter * zoomScale * u_pixelRatio;
  float textHeight = a_textHeight * zoomScale * u_pixelRatio;
  float baselineToDescent = textHeight / 2.0 - verticalCenter;
  float baselineToAscent = textHeight / 2.0 + verticalCenter;

  if (a_positionMode < 0.5) {
    // Right: vertically center
    charPixelPos.y += verticalCenter;
  } else if (a_positionMode < 1.5) {
    // Left: right-align and vertically center
    charPixelPos.x -= labelWidth;
    charPixelPos.y += verticalCenter;
  } else if (a_positionMode < 2.5) {
    // Above: center horizontally, bottom of text at anchor
    charPixelPos.x -= labelWidth * 0.5;
    charPixelPos.y -= baselineToDescent;
  } else if (a_positionMode < 3.5) {
    // Below: center horizontally, top of text at anchor
    charPixelPos.x -= labelWidth * 0.5;
    charPixelPos.y += baselineToAscent;
  } else {
    // Over: center both
    charPixelPos.x -= labelWidth * 0.5;
    charPixelPos.y += verticalCenter;
  }

  // Apply label angle rotation. Graph-aligned labels add the camera angle so the
  // whole label orbits the node in lockstep with the frame-pass edge distance.
  float labelAngle = a_labelAngle - labelRotation * u_cameraAngle;
  float la_c = cos(labelAngle);
  float la_s = sin(labelAngle);
  mat2 labelRotMat = mat2(la_c, -la_s, la_s, la_c);
  charPixelPos = labelRotMat * charPixelPos;

  // Snap node center to pixel grid so label/backdrop/attachment move as a unit
  vec2 nodeScreen = vec2(
    (anchorClip.x + 1.0) * u_resolution.x,
    (1.0 - anchorClip.y) * u_resolution.y
  ) * 0.5;
  charPixelPos += (round(nodeScreen) - nodeScreen) * u_labelPixelSnapping;

  // Convert to NDC (flip Y: screen Y-down -> clip Y-up)
  vec2 ndcOffset = vec2(charPixelPos.x, -charPixelPos.y) * 2.0 / u_resolution;
  gl_Position = vec4(anchorClip.xy + ndcOffset, 0.0, 1.0);

  // -------------------------------------------------------------------------
  // Step 5: Texture coordinates
  // -------------------------------------------------------------------------
  v_texCoord = vec3((a_texCoords.xy + cornerOffset * a_texCoords.zw) / u_atlasSize, a_atlasLayer);

  // -------------------------------------------------------------------------
  // Step 6: Pass color
  // -------------------------------------------------------------------------
  v_color = a_color;
  v_color.a *= bias;
}
`);return n}function Iu(){var a=`#version 300 es
precision highp float;

in vec3 v_texCoord;
in vec4 v_color;
in float v_fontScale;

uniform mediump sampler2DArray u_atlas;
uniform float u_gamma;
uniform float u_sdfBuffer;
uniform float u_pixelRatio;

// Fragment output (single target - picking handled via separate pass)
out vec4 fragColor;

void main() {
  #ifdef PICKING_MODE
    // Labels are not pickable - discard all fragments in picking mode
    fragColor = vec4(0.0);
    discard;
  #else
    // Sample SDF value from atlas (high = inside glyph, low = outside)
    float sdfValue = texture(u_atlas, v_texCoord).a;

    // Edge threshold: 1.0 - cutoff = 0.75 for default cutoff=0.25
    // This is where the glyph edge is located in the SDF
    float edgeThreshold = 1.0 - u_sdfBuffer;

    // Gamma controls the anti-aliasing band width.
    // Scale inversely with font scale so small labels get a wider AA band
    // (smoother) and large labels get a tighter band (sharper).
    float gamma = u_gamma / (u_pixelRatio * v_fontScale);

    // Pure gamma-based anti-aliasing using smoothstep
    // The AA band extends from (threshold - gamma) to (threshold + gamma)
    float alpha = smoothstep(edgeThreshold - gamma, edgeThreshold + gamma, sdfValue);

    // Premultiplied alpha output for correct blending
    float finalAlpha = v_color.a * alpha;
    fragColor = vec4(v_color.rgb * finalAlpha, finalAlpha);
  #endif
}
`;return a}function Nu(){return["u_matrix","u_sizeRatio","u_correctionRatio","u_cameraAngle","u_resolution","u_atlasSize","u_atlas","u_gamma","u_sdfBuffer","u_pixelRatio","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_nodeFrameTexture","u_nodeFrameTextureWidth","u_zoomLabelSizeRatio","u_labelPixelSnapping"]}function Mu(){return{vertexShader:Fu(),fragmentShader:Iu(),uniforms:Nu()}}function Gu(a,n,t,e){var r,i,o=e.label,s=o===void 0?{}:o,l=(r=s.margin)!==null&&r!==void 0?r:an,d=(i=s.zoomToLabelSizeRatioFunction)!==null&&i!==void 0?i:function(){return 1},u=Mu(),c=(function(f){function h(v,g,m){var p,y,x,S;if(ye(this,h),S=Fe(this,h,[v,g,m]),E(S,"atlasTexture",null),E(S,"atlasNeedsUpdate",!1),E(S,"labelGlyphCache",new Map),S.atlasFontSize=lt.fontSize*wn(),S.atlasManager=new Nt({fontSize:S.atlasFontSize}),S.gamma=.025,S.sdfBuffer=lt.cutoff,S.atlasTexture=zo(v),!S.atlasTexture)throw new Error("NodeLabelProgram: failed to create atlas texture");S.atlasManager.on(Nt.ATLAS_UPDATED_EVENT,function(){S.atlasNeedsUpdate=!0});var _={family:((p=s.font)===null||p===void 0?void 0:p.family)||"sans-serif",weight:((y=s.font)===null||y===void 0?void 0:y.weight)||"normal",style:((x=s.font)===null||x===void 0?void 0:x.style)||"normal"};return S.defaultFontKey=S.atlasManager.registerFont(_),S}return Ie(h,f),be(h,[{key:"getDefinition",value:function(){var g=WebGL2RenderingContext,m=g.FLOAT,p=g.UNSIGNED_BYTE,y=g.TRIANGLE_STRIP;return{VERTICES:4,VERTEX_SHADER_SOURCE:u.vertexShader,FRAGMENT_SHADER_SOURCE:u.fragmentShader,METHOD:y,UNIFORMS:u.uniforms,ATTRIBUTES:[{name:"a_nodeIndex",size:1,type:m},{name:"a_charOffset",size:2,type:m},{name:"a_charSize",size:2,type:m},{name:"a_texCoords",size:4,type:m},{name:"a_atlasLayer",size:1,type:m},{name:"a_color",size:4,type:p,normalized:!0},{name:"a_margin",size:1,type:m},{name:"a_positionMode",size:1,type:m},{name:"a_labelWidth",size:1,type:m},{name:"a_labelHeight",size:1,type:m},{name:"a_verticalCenter",size:1,type:m},{name:"a_textHeight",size:1,type:m},{name:"a_labelAngle",size:1,type:m}],CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:m}],CONSTANT_DATA:[[-1,-1],[1,-1],[-1,1],[1,1]]}}},{key:"prepareLabelGlyphs",value:function(g,m){if(m.hidden||!m.text){this.labelGlyphCache.delete(g);return}var p=m.text,y=m.fontKey||this.defaultFontKey;this.atlasManager.ensureGlyphs(p,y);var x=[],S=[],_=0,T=0,C=0,D=V(p),P;try{for(D.s();!(P=D.n()).done;){var k=P.value,I=k.codePointAt(0);if(I===void 0){x.push(void 0),S.push(_);continue}var L=this.atlasManager.getGlyph(I,y);x.push(L),S.push(_),L&&(_+=L.advance,T=Math.max(T,L.bearingY),C=Math.max(C,L.atlasHeight-L.bearingY))}}catch(G){D.e(G)}finally{D.f()}this.labelGlyphCache.set(g,{glyphs:x,xOffsets:S,totalWidth:_,totalHeight:T+C,verticalCenterOffset:(T-C)/2})}},{key:"processCharacter",value:function(g,m,p,y){var x=this.floats,S=this.STRIDE,_=g*S,T=this.labelGlyphCache.get(m.parentKey);if(!T||!T.glyphs[y]){for(var C=0;C<S;C++)x[_+C]=0;return}var D=T.glyphs[y],P=T.xOffsets[y],k=m.size/this.atlasFontSize,I=et(m.color),L=_;x[L++]=m.nodeIndex,x[L++]=(P+D.bearingX)*k,x[L++]=-D.bearingY*k,x[L++]=D.atlasWidth*k,x[L++]=D.atlasHeight*k,x[L++]=D.atlasX,x[L++]=D.atlasY,x[L++]=D.atlasWidth,x[L++]=D.atlasHeight,x[L++]=D.atlasIndex,x[L++]=I,x[L++]=m.margin,x[L++]=nn[m.position],x[L++]=T.totalWidth*k,x[L++]=m.size,x[L++]=T.verticalCenterOffset*k,x[L++]=T.totalHeight*k,x[L++]=m.labelAngle}},{key:"processLabel",value:function(g,m,p){return this.prepareLabelGlyphs(g,p),Be(h,"processLabel",this,3)([g,m,p])}},{key:"updateAtlasTexture",value:function(){if(this.atlasNeedsUpdate){var g=this.atlasManager.getTextures();g.length===0||!this.atlasTexture||(Bo(this.normalProgram.gl,this.atlasTexture,g),this.atlasNeedsUpdate=!1)}}},{key:"setUniforms",value:function(g,m){var p=m.gl,y=m.uniformLocations;p.uniformMatrix3fv(y.u_matrix,!1,g.matrix),p.uniform1f(y.u_sizeRatio,g.sizeRatio),p.uniform1f(y.u_correctionRatio,g.correctionRatio),p.uniform1f(y.u_cameraAngle,g.cameraAngle),p.uniform2f(y.u_resolution,g.width*g.pixelRatio,g.height*g.pixelRatio);var x=_r(this.atlasManager.getTextures()),S=Se(x,2),_=S[0],T=S[1];p.uniform2f(y.u_atlasSize,_,T),p.activeTexture(p.TEXTURE0),p.bindTexture(p.TEXTURE_2D_ARRAY,this.atlasTexture),p.uniform1i(y.u_atlas,0),y.u_nodeDataTexture!==void 0&&p.uniform1i(y.u_nodeDataTexture,g.nodeDataTextureUnit),y.u_nodeDataTextureWidth!==void 0&&p.uniform1i(y.u_nodeDataTextureWidth,g.nodeDataTextureWidth),y.u_minNodeSize!==void 0&&p.uniform1f(y.u_minNodeSize,g.minNodeSize*g.sizeRatio),p.uniform1i(y.u_nodeFrameTexture,g.nodeFrameTextureUnit),p.uniform1i(y.u_nodeFrameTextureWidth,g.nodeFrameTextureWidth),p.uniform1f(y.u_gamma,this.gamma),p.uniform1f(y.u_sdfBuffer,this.sdfBuffer),p.uniform1f(y.u_pixelRatio,g.pixelRatio),p.uniform1f(y.u_zoomLabelSizeRatio,1/h.zoomToLabelSizeRatioFunction(g.zoomRatio)),p.uniform1f(y.u_labelPixelSnapping,g.labelPixelSnapping)}},{key:"renderProgram",value:function(g,m){this.updateAtlasTexture(),this.atlasManager.hasPendingGlyphs()&&(this.atlasManager.flush(),this.updateAtlasTexture()),Be(h,"renderProgram",this,3)([g,m])}},{key:"registerFont",value:function(g){var m=arguments.length>1&&arguments[1]!==void 0?arguments[1]:"normal",p=arguments.length>2&&arguments[2]!==void 0?arguments[2]:"normal";return this.atlasManager.registerFont({family:g,weight:m,style:p})}},{key:"getAtlasManager",value:function(){return this.atlasManager}},{key:"measureLabel",value:function(g,m,p){var y=p||this.defaultFontKey;this.atlasManager.ensureGlyphs(g,y),this.atlasManager.hasPendingGlyphs()&&this.atlasManager.flush();var x=0,S=0,_=0,T=V(g),C;try{for(T.s();!(C=T.n()).done;){var D=C.value,P=D.codePointAt(0);if(P!==void 0){var k=this.atlasManager.getGlyph(P,y);k&&(x+=k.advance,S=Math.max(S,k.bearingY),_=Math.max(_,k.atlasHeight-k.bearingY))}}}catch(L){T.e(L)}finally{T.f()}var I=m/this.atlasFontSize;return{width:x*I,height:m,textHeight:(S+_)*I}}},{key:"ensureGlyphsReady",value:function(g,m){var p=m||this.defaultFontKey,y=V(g),x;try{for(y.s();!(x=y.n()).done;){var S=x.value;this.atlasManager.ensureGlyphs(S,p)}}catch(_){y.e(_)}finally{y.f()}this.atlasManager.flush()}},{key:"kill",value:function(){var g=this.normalProgram.gl;this.atlasTexture&&(g.deleteTexture(this.atlasTexture),this.atlasTexture=null),this.atlasManager.destroy(),this.labelGlyphCache.clear(),Be(h,"kill",this,3)([])}}])})(Go);return E(c,"labelMargin",l),E(c,"zoomToLabelSizeRatioFunction",d),new c(a,n,t)}var zu=`#version 300 es
precision highp float;

in float v_edgeDist;

// R32F target: only the .r channel is stored.
out vec4 fragColor;

void main() {
  fragColor = vec4(v_edgeDist, 0.0, 0.0, 0.0);
}
`;function Bu(a,n,t){var e=mr(a),r=Ln(a).map(function(v){return"uniform ".concat(v.type," ").concat(v.name,";")}).join(`
`),i=uu(a,t),o=i.code,s=i.multiShape,l=on(a,n),d=Object.keys(l.specs).map(function(v){return"float v_".concat(v,";")}).join(`
`),u=tn(l,{varPrefix:"nodeAttr",baseTexelExpr:"nodeIdx * u_layerAttributeTexelsPerNode",textureWidthUniform:"u_layerAttributeTextureWidth",textureSamplerUniform:"u_layerAttributeTexture"}),c=u.fetchCode,f=u.varyingAssignments,h=`#version 300 es
precision highp float;

uniform float u_cameraAngle;
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform float u_frameTextureWidth;
uniform float u_frameTextureHeight;
uniform sampler2D u_layerAttributeTexture;
uniform int u_layerAttributeTextureWidth;
uniform int u_layerAttributeTexelsPerNode;
`.concat(r,`

in float a_nodeIndex;     // node-data texture index (also the target frame texel)
in float a_positionMode;  // 0=right 1=left 2=above 3=below 4=over
in float a_labelAngle;    // intrinsic label angle (radians)

out float v_edgeDist;

// Shape attributes (plain globals: this pass is vertex-only)
`).concat(d,`

`).concat(pt,`
`).concat(Mt,`
`).concat(e,`
`).concat(o,`
`).concat(Po,`

void main() {
  int nodeIdx = int(a_nodeIndex);
`).concat(c,`
`).concat(f,`
  `).concat(s?`// Multi-shape: the shape id lives in the node-data texture's .w channel:
  g_shapeId = int(readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx).w);`:"// Single-shape mode, shape id not needed",`

  // Per-node rotation alignment (0 = viewport, 1 = graph).
  vec4 nodeFlags = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, nodeIdx);
  float nodeRotation = nodeFlags.r;
  float labelRotation = nodeFlags.g;

  // Effective angle: intrinsic (style-given) plus the camera angle when the label
  // is graph-aligned. The companions place the box at this same angle.
  float effectiveAngle = a_labelAngle - labelRotation * u_cameraAngle;

  // The "over" mode (4) sits on the node center, so it has no edge distance.
  float edgeDist = 0.0;
  if (a_positionMode < 4.0) {
    vec2 screenDir = getLabelDirection(a_positionMode);
    // Rotate by the effective label angle. Inlined rather than via rotate2D()
    // because the shape SDFs (getShapeGLSLForShapes) already define that helper
    // for multi-shape programs, and redefining it would be a GLSL error.
    float ea_c = cos(effectiveAngle);
    float ea_s = sin(effectiveAngle);
    vec2 rotatedScreenDir = mat2(ea_c, -ea_s, ea_s, ea_c) * screenDir;
    // Screen (Y-down) -> SDF (Y-up).
    vec2 sdfDir = vec2(rotatedScreenDir.x, -rotatedScreenDir.y);
    // Counter-rotate into the shape's local frame for graph-aligned nodes, so the
    // boundary is queried against the shape's actual on-screen orientation.
    float nodeCa = -u_cameraAngle * nodeRotation;
    float nc = cos(nodeCa), ns = sin(nodeCa);
    sdfDir = mat2(nc, -ns, ns, nc) * sdfDir;
    edgeDist = findEdgeDistance(sdfDir, 1.0);
  }
  v_edgeDist = edgeDist;

  // Scatter to this node's texel center in the frame texture.
  float x = mod(a_nodeIndex, u_frameTextureWidth);
  float y = floor(a_nodeIndex / u_frameTextureWidth);
  vec2 ndc = (vec2(x, y) + 0.5) / vec2(u_frameTextureWidth, u_frameTextureHeight) * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`);return h}var Wo=(function(){function a(n,t){ye(this,a),E(this,"uniformLocations",{});var e=t.shapes,r=t.layers,i=t.shapeGlobalIds;if(e.length===0)throw new Error("NodeLabelFramePass: at least one shape must be provided");this.gl=n,this.shapeUniforms=Ln(e),this.hasAttributeData=Object.keys(on(e,r).offsets).length>0,this.vertexShader=gr(n,Bu(e,r,i)),this.fragmentShader=pr(n,zu),this.program=vr(n,[this.vertexShader,this.fragmentShader]);var o=["u_cameraAngle","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_frameTextureWidth","u_frameTextureHeight","u_layerAttributeTexture","u_layerAttributeTextureWidth","u_layerAttributeTexelsPerNode"].concat(re(this.shapeUniforms.map(function(p){return p.name}))),s=V(o),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;this.uniformLocations[d]=n.getUniformLocation(this.program,d)}}catch(p){s.e(p)}finally{s.f()}var u=a.FLOATS_PER_POINT*4;this.vao=n.createVertexArray(),this.buffer=n.createBuffer(),n.bindVertexArray(this.vao),n.bindBuffer(n.ARRAY_BUFFER,this.buffer);var c=V([["a_nodeIndex",0],["a_positionMode",4],["a_labelAngle",8]]),f;try{for(c.s();!(f=c.n()).done;){var h=Se(f.value,2),v=h[0],g=h[1],m=n.getAttribLocation(this.program,v);m>=0&&(n.enableVertexAttribArray(m),n.vertexAttribPointer(m,1,n.FLOAT,!1,u,g))}}catch(p){c.e(p)}finally{c.f()}n.bindVertexArray(null)}return be(a,[{key:"run",value:function(t,e,r,i,o){if(e!==0){var s=this.gl;s.useProgram(this.program),s.bindVertexArray(this.vao),s.bindBuffer(s.ARRAY_BUFFER,this.buffer),s.bufferData(s.ARRAY_BUFFER,t.subarray(0,e*a.FLOATS_PER_POINT),s.DYNAMIC_DRAW);var l=this.uniformLocations;s.uniform1f(l.u_cameraAngle,i.cameraAngle),s.uniform1i(l.u_nodeDataTexture,i.nodeDataTextureUnit),s.uniform1i(l.u_nodeDataTextureWidth,i.nodeDataTextureWidth),s.uniform1f(l.u_minNodeSize,i.minNodeSize*i.sizeRatio),s.uniform1f(l.u_frameTextureWidth,r.getTextureWidth()),s.uniform1f(l.u_frameTextureHeight,r.getTextureHeight()),this.hasAttributeData&&o&&(o.bind(_t),l.u_layerAttributeTexture&&s.uniform1i(l.u_layerAttributeTexture,_t),l.u_layerAttributeTextureWidth&&s.uniform1i(l.u_layerAttributeTextureWidth,o.getTextureWidth()),l.u_layerAttributeTexelsPerNode&&s.uniform1i(l.u_layerAttributeTexelsPerNode,o.getTexelsPerItem()));var d=V(this.shapeUniforms),u;try{for(d.s();!(u=d.n()).done;){var c=u.value;xr(s,this.uniformLocations[c.name],c)}}catch(f){d.e(f)}finally{d.f()}r.bindAsRenderTarget(),s.disable(s.BLEND),s.disable(s.DEPTH_TEST),s.drawArrays(s.POINTS,0,e),s.bindFramebuffer(s.FRAMEBUFFER,null),s.bindVertexArray(null)}}},{key:"kill",value:function(){var t=this.gl;t.deleteProgram(this.program),t.deleteShader(this.vertexShader),t.deleteShader(this.fragmentShader),t.deleteBuffer(this.buffer),t.deleteVertexArray(this.vao)}}])})();E(Wo,"FLOATS_PER_POINT",3);function Oo(a,n,t,e,r){var i,o=e.label,s=o===void 0?{}:o,l=e.shapes;if(l.length===0)throw new Error("createNodeProgram: at least one shape must be provided in 'shapes'");var d={},u=[],c;l.forEach(function(C,D){var P=eu(C);D===0&&(c=P),d[C.name]=D,u[D]=kn(P)});var f=re(e.layers),h=bo({shapes:l,layers:f,shapeGlobalIds:l.length>1?u:void 0,antialias:r}),v=Gu(a,null,t,{label:s}),g=Au(a,null,t,{shapes:l,layers:f,getAttributeTexture:function(){return T.getAttributeTexture()},label:s,shapeGlobalIds:l.length>1?u:void 0}),m=Cu(a,n,t,{label:s}),p=e.labelAttachments&&Object.keys(e.labelAttachments).length>0?mu(a,null,t,{label:s}):null,y=new Wo(a,{shapes:l,layers:f,shapeGlobalIds:l.length>1?u:void 0}),x=Da(l,f),S=nt(x),_=(i=(function(C){function D(P,k,I){var L;ye(this,D),L=Fe(this,D,[P,k,I]),E(L,"layerLifecycles",new Map),E(L,"layersNeedingRegeneration",new Set),E(L,"attrDescriptors",[]),L._pickingBuffer=k;var G=_.layerTextures.get(P);G||(G=new Ea(P,S),_.layerTextures.set(P,G)),L.layerAttributeTexture=G;var A=_.textureRefCounts.get(P)||0;_.textureRefCounts.set(P,A+1),L.packedAttributeData=new Float32Array(S.floatsPerItem),f.forEach(function(z,B){if(z.lifecycle){var M={gl:P,renderer:{refresh:function(){return I.refresh()}},getUniformLocation:function(Y){return P.getUniformLocation(L.normalProgram.program,Y)},requestShaderRegeneration:function(){L.layersNeedingRegeneration.add(B)},requestRefresh:function(){I.refresh()}},W=z.lifecycle(M);L.layerLifecycles.set(B,W)}}),L.layerLifecycles.forEach(function(z){var B;(B=z.init)===null||B===void 0||B.call(z)});var R=new Map;return L.layerLifecycles.forEach(function(z,B){z.getAttributeData&&R.set(B,z)}),L.attrDescriptors=wa(x,S,R),L}return Ie(D,C),be(D,[{key:"getDefinition",value:function(){var k=WebGL2RenderingContext,I=k.FLOAT,L=k.TRIANGLE_STRIP;return{VERTICES:4,VERTEX_SHADER_SOURCE:h.vertexShader,FRAGMENT_SHADER_SOURCE:h.fragmentShader,METHOD:L,UNIFORMS:h.uniforms,ATTRIBUTES:h.attributes,CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:I}],CONSTANT_DATA:[[-1,-1],[1,-1],[-1,1],[1,1]]}}},{key:"maybeRegenerateShaders",value:function(){var k=this;if(this.layersNeedingRegeneration.size!==0){f=f.map(function(B,M){if(k.layersNeedingRegeneration.has(M)){var W=k.layerLifecycles.get(M);if(W!=null&&W.regenerate){var H=W.regenerate();return q(q({},H),{},{lifecycle:B.lifecycle})}}return B}),this.layersNeedingRegeneration.clear(),h=bo({shapes:l,layers:f,shapeGlobalIds:l.length>1?u:void 0,antialias:this.renderer.getSetting("antialiasNodes")});var I=this.normalProgram.gl,L=this.normalProgram,G=L.program,A=L.buffer,R=L.vertexShader,z=L.fragmentShader;I.deleteProgram(G),I.deleteBuffer(A),I.deleteShader(R),I.deleteShader(z),this.normalProgram=this.getProgramInfo("normal",I,h.vertexShader,h.fragmentShader,this._pickingBuffer)}}},{key:"getAttributeTexture",value:function(){return this.layerAttributeTexture}},{key:"uploadLayerTexture",value:function(){this.layerAttributeTexture.upload()}},{key:"process",value:function(k,I,L,G){var A=I*this.STRIDE;if(L.visibility==="hidden"){for(var R=A+this.STRIDE;A<R;A++)this.floats[A]=0;this.floats[I*this.STRIDE]=Io;return}this.processVisibleItem(Zt(k),A,L,G)}},{key:"processVisibleItem",value:function(k,I,L,G){var A,R=this.floats,z=this.ints;if(R[I++]=G,z[I++]=k,R[I++]=(A=L.opacity)!==null&&A!==void 0?A:1,S.floatsPerItem!==0){var B=this.packedAttributeData;Aa(this.attrDescriptors,L,B,L.color,this.layerLifecycles,0),this.layerAttributeTexture.updateAllAttributesAtRow(G,B)}}},{key:"setUniforms",value:function(k,I){var L=this,G=I.gl,A=I.uniformLocations;A.u_matrix&&G.uniformMatrix3fv(A.u_matrix,!1,k.matrix),A.u_sizeRatio&&G.uniform1f(A.u_sizeRatio,k.sizeRatio),A.u_correctionRatio&&G.uniform1f(A.u_correctionRatio,k.correctionRatio),A.u_pickingPadding&&G.uniform1f(A.u_pickingPadding,k.nodePickingPadding),A.u_cameraAngle&&G.uniform1f(A.u_cameraAngle,k.cameraAngle),A.u_nodeDataTexture&&G.uniform1i(A.u_nodeDataTexture,k.nodeDataTextureUnit),A.u_nodeDataTextureWidth&&G.uniform1i(A.u_nodeDataTextureWidth,k.nodeDataTextureWidth),A.u_minNodeSize&&G.uniform1f(A.u_minNodeSize,k.minNodeSize*k.sizeRatio),A.u_layerAttributeTexture&&(this.layerAttributeTexture.bind(_t),G.uniform1i(A.u_layerAttributeTexture,_t)),A.u_layerAttributeTextureWidth&&G.uniform1i(A.u_layerAttributeTextureWidth,this.layerAttributeTexture.getTextureWidth()),A.u_layerAttributeTexelsPerNode&&G.uniform1i(A.u_layerAttributeTexelsPerNode,this.layerAttributeTexture.getTexelsPerItem()),l.forEach(function(R){R.uniforms.forEach(function(z){L.setTypedUniform(z,I)})}),f.forEach(function(R){R.uniforms.forEach(function(z){L.setTypedUniform(z,I)})})}},{key:"render",value:function(k,I,L){this.maybeRegenerateShaders(),Be(D,"render",this,3)([k,I,L])}},{key:"renderProgram",value:function(k,I){var L=I.gl,G=I.program;L.useProgram(G),I===this.normalProgram&&this.layerLifecycles.forEach(function(A){var R;(R=A.beforeRender)===null||R===void 0||R.call(A)}),Be(D,"renderProgram",this,3)([k,I])}},{key:"kill",value:function(){this.layerLifecycles.forEach(function(L){var G;(G=L.kill)===null||G===void 0||G.call(L)}),this.layerLifecycles.clear();var k=this.normalProgram.gl,I=(_.textureRefCounts.get(k)||1)-1;I<=0?(this.layerAttributeTexture.kill(),_.layerTextures.delete(k),_.textureRefCounts.delete(k)):_.textureRefCounts.set(k,I),Be(D,"kill",this,3)([])}}])})(Gt),E(i,"layerTextures",new WeakMap),E(i,"textureRefCounts",new WeakMap),i),T=new _(a,null,t);return{nodeProgram:T,labelProgram:v,backdropProgram:g,labelBackgroundProgram:m,attachmentProgram:p,framePass:y,shapeSlug:c,shapeNameToIndex:l.length>1?d:void 0,shapeGlobalIds:l.length>1?u:void 0}}function sn(a,n,t){return a.apply(n,t)}var Tt=6;function Fn(a){var n=a.offsets,t=a.specs,e=a.floatsPerItem,r=Object.keys(n);if(r.length===0||e===0)return{uniformDeclarations:"",uniformNames:[],vertexVaryingDeclarations:"",fragmentVaryingDeclarations:"",fetchCode:"",varyingAssignments:""};var i=`
uniform sampler2D u_edgeAttributeTexture;
uniform int u_edgeAttributeTextureWidth;
uniform int u_edgeAttributeTexelsPerEdge;`,o=["u_edgeAttributeTexture","u_edgeAttributeTextureWidth","u_edgeAttributeTexelsPerEdge"],s=r.map(function(h){var v=t[h].size===1?"float":"vec".concat(t[h].size);return"".concat(v," v_").concat(h,";")}),l=s.map(function(h){return"out ".concat(h)}).join(`
`),d=s.map(function(h){return"in ".concat(h)}).join(`
`),u=tn(a,{varPrefix:"attr",baseTexelExpr:"edgeIdx * u_edgeAttributeTexelsPerEdge",textureWidthUniform:"u_edgeAttributeTextureWidth",textureSamplerUniform:"u_edgeAttributeTexture"}),c=u.fetchCode,f=u.varyingAssignments;return{uniformDeclarations:i,uniformNames:o,vertexVaryingDeclarations:l,fragmentVaryingDeclarations:d,fetchCode:c,varyingAssignments:f}}function Wu(a){return`
float findSourceClampT_`.concat(a,`(vec2 source, float sourceSize, int sourceShapeId, float sourceRotateAlign, vec2 target, float margin) {
  float lo = 0.0, hi = 0.5;
  float nodeExtent = sourceSize * u_correctionRatio / u_sizeRatio * 2.0;
  float effectiveSize = 1.0 - u_correctionRatio / nodeExtent;

  // Counter-rotate the query point so viewport-aligned nodes (rotateAlign=0) are
  // clamped against their on-screen orientation; graph-aligned nodes skip it.
  float ca = u_cameraAngle * (1.0 - sourceRotateAlign);
  float rc = cos(ca), rs = sin(ca);
  mat2 rot = mat2(rc, -rs, rs, rc);

  for (int i = 0; i < 12; i++) {
    float mid = (lo + hi) * 0.5;
    vec2 pos = path_`).concat(a,`_position(mid, source, target);
    vec2 localPos = rot * ((pos - source) / nodeExtent);
    float sdf = querySDF(sourceShapeId, localPos, effectiveSize);
    if (sdf < 0.0) lo = mid;
    else hi = mid;
  }

  float pathLen = path_`).concat(a,`_length(source, target);
  float marginT = (margin * u_correctionRatio / u_sizeRatio) / pathLen;
  return (lo + hi) * 0.5 + marginT;
}
`)}function Ou(a){return`
float findTargetClampT_`.concat(a,`(vec2 source, vec2 target, float targetSize, int targetShapeId, float targetRotateAlign, float margin) {
  float lo = 0.5, hi = 1.0;
  float nodeExtent = targetSize * u_correctionRatio / u_sizeRatio * 2.0;
  float effectiveSize = 1.0 - u_correctionRatio / nodeExtent;

  // See findSourceClampT_ for the rotation rationale.
  float ca = u_cameraAngle * (1.0 - targetRotateAlign);
  float rc = cos(ca), rs = sin(ca);
  mat2 rot = mat2(rc, -rs, rs, rc);

  for (int i = 0; i < 12; i++) {
    float mid = (lo + hi) * 0.5;
    vec2 pos = path_`).concat(a,`_position(mid, source, target);
    vec2 localPos = rot * ((pos - target) / nodeExtent);
    float sdf = querySDF(targetShapeId, localPos, effectiveSize);
    if (sdf < 0.0) hi = mid;
    else lo = mid;
  }

  float pathLen = path_`).concat(a,`_length(source, target);
  float marginT = (margin * u_correctionRatio / u_sizeRatio) / pathLen;
  return (lo + hi) * 0.5 - marginT;
}
`)}function Uo(a){return`
// Auto-generated numerical tangent (from position via finite differences)
vec2 path_`.concat(a,`_tangent(float t, vec2 source, vec2 target) {
  float epsilon = 0.001;
  float t1 = max(0.0, t - epsilon);
  float t2 = min(1.0, t + epsilon);
  vec2 p1 = path_`).concat(a,`_position(t1, source, target);
  vec2 p2 = path_`).concat(a,`_position(t2, source, target);
  return normalize(p2 - p1);
}

// Auto-generated normal (perpendicular to tangent)
vec2 path_`).concat(a,`_normal(float t, vec2 source, vec2 target) {
  vec2 tangent = path_`).concat(a,`_tangent(t, source, target);
  return vec2(-tangent.y, tangent.x);
}
`)}function Uu(a){return`
// Auto-generated path length (samples position 16 times)
float path_`.concat(a,`_length(vec2 source, vec2 target) {
  float len = 0.0;
  vec2 prev = path_`).concat(a,`_position(0.0, source, target);
  for (int i = 1; i <= 16; i++) {
    float t = float(i) / 16.0;
    vec2 curr = path_`).concat(a,`_position(t, source, target);
    len += length(curr - prev);
    prev = curr;
  }
  return len;
}
`)}function Hu(a){return`
// Auto-generated closest_t (coarse sample + ternary search)
float path_`.concat(a,`_closest_t(vec2 p, vec2 source, vec2 target) {
  // Coarse search: find best among 10 samples
  float bestT = 0.0;
  float bestDist = 1e10;
  for (int i = 0; i <= 10; i++) {
    float t = float(i) / 10.0;
    vec2 pos = path_`).concat(a,`_position(t, source, target);
    float d = length(p - pos);
    if (d < bestDist) {
      bestDist = d;
      bestT = t;
    }
  }

  // Refine with ternary search
  float lo = max(0.0, bestT - 0.1);
  float hi = min(1.0, bestT + 0.1);
  for (int i = 0; i < 10; i++) {
    float mid1 = lo + (hi - lo) / 3.0;
    float mid2 = hi - (hi - lo) / 3.0;
    float d1 = length(p - path_`).concat(a,`_position(mid1, source, target));
    float d2 = length(p - path_`).concat(a,`_position(mid2, source, target));
    if (d1 < d2) {
      hi = mid2;
    } else {
      lo = mid1;
    }
  }
  return (lo + hi) * 0.5;
}
`)}function $u(a){return`
// Auto-generated signed distance (via closest_t + normal)
float path_`.concat(a,`_distance(vec2 p, vec2 source, vec2 target) {
  float closestT = path_`).concat(a,`_closest_t(p, source, target);
  vec2 closest = path_`).concat(a,`_position(closestT, source, target);
  vec2 diff = p - closest;
  float dist = length(diff);
  if (dist < 0.0001) return 0.0;

  // Get normal at closest point
  vec2 normal = path_`).concat(a,`_normal(closestT, source, target);
  return dist * sign(dot(diff, normal));
}
`)}function Vu(a){return`
// Auto-generated t_at_distance (binary search)
float path_`.concat(a,`_t_at_distance(float targetDist, vec2 source, vec2 target) {
  if (targetDist <= 0.0) return 0.0;

  float totalLen = path_`).concat(a,`_length(source, target);
  if (targetDist >= totalLen) return 1.0;

  // Binary search for t
  float lo = 0.0, hi = 1.0;
  for (int i = 0; i < 12; i++) {
    float mid = (lo + hi) * 0.5;

    // Compute arc length from 0 to mid
    float arcLen = 0.0;
    vec2 prev = path_`).concat(a,`_position(0.0, source, target);
    for (int j = 1; j <= 8; j++) {
      float t = mid * float(j) / 8.0;
      vec2 curr = path_`).concat(a,`_position(t, source, target);
      arcLen += length(curr - prev);
      prev = curr;
    }

    if (arcLen < targetDist) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}
`)}function ya(a,n){var t=new RegExp("\\b(float|vec[234]|void|int|bool)\\s+".concat(n,"\\s*\\("));return t.test(a)}function Ho(a,n){var t=[];return ya(n,"path_".concat(a,"_length"))||t.push(Uu(a)),ya(n,"path_".concat(a,"_closest_t"))||t.push(Hu(a)),ya(n,"path_".concat(a,"_distance"))||t.push($u(a)),ya(n,"path_".concat(a,"_t_at_distance"))||t.push(Vu(a)),t.length>0?`
// ============================================================================
// Auto-generated fallback functions (path only provided position)
// ============================================================================
`.concat(t.join(`
`)):""}function $o(a){var n,t,e,r=a.paths,i=a.layers,o=(n=a.extremities)!==null&&n!==void 0?n:[];if(r.length===0)throw new Error("At least one path is required in 'paths'");if(i.length===0)throw new Error("At least one layer is required in 'layers'");var s=(t=a.defaultHead)!==null&&t!==void 0?t:"none",l=(e=a.defaultTail)!==null&&e!==void 0?e:"none";return{paths:r,extremities:o,layers:i,path:r[0],layer:i[0],defaultHead:s,defaultTail:l}}var Vo=WebGL2RenderingContext,Cn=Vo.FLOAT,To=Vo.UNSIGNED_BYTE;function qu(a,n,t){var e=new Set(["u_matrix","u_sizeRatio","u_correctionRatio","u_zoomRatio","u_pixelRatio","u_cameraAngle","u_minEdgeThickness","u_pickingPadding","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_edgeDataTexture","u_edgeDataTextureWidth","u_edgeFrameTexture","u_edgeFrameTextureWidth","u_edgeAttributeTexture","u_edgeAttributeTextureWidth","u_edgeAttributeTexelsPerEdge"]),r=new Set(e);return a.forEach(function(i){return i.uniforms.forEach(function(o){return r.add(o.name)})}),n.forEach(function(i){return i.uniforms.forEach(function(o){return r.add(o.name)})}),t.forEach(function(i){return i.uniforms.forEach(function(o){return r.add(o.name)})}),Array.from(r)}function Tr(a){var n=new Set,t=[],e=V(a),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;n.has(i.name)||(n.add(i.name),t.push("// Path: ".concat(i.name)),t.push(i.glsl),t.push(Uo(i.name)),t.push(Ho(i.name,i.glsl)))}}catch(o){e.e(o)}finally{e.f()}return t.join(`

`)}function ju(a){var n=[],t=V(a),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;n.push("// Extremity: ".concat(r.name)),n.push(r.glsl)}}catch(i){t.e(i)}finally{t.f()}return n.join(`

`)}var Xu=[{queryName:"queryPathPosition",pathFunc:"position",returnType:"vec2",params:"float t, vec2 source, vec2 target",args:"t, source, target"},{queryName:"queryPathTangent",pathFunc:"tangent",returnType:"vec2",params:"float t, vec2 source, vec2 target",args:"t, source, target"},{queryName:"queryPathNormal",pathFunc:"normal",returnType:"vec2",params:"float t, vec2 source, vec2 target",args:"t, source, target"},{queryName:"queryPathLength",pathFunc:"length",returnType:"float",params:"vec2 source, vec2 target",args:"source, target"},{queryName:"queryPathClosestT",pathFunc:"closest_t",returnType:"float",params:"vec2 p, vec2 source, vec2 target",args:"p, source, target"}];function Yu(a,n){var t=n.queryName,e=n.pathFunc,r=n.returnType,i=n.params,o=n.args;if(a.length===1)return"".concat(r," ").concat(t,"(int pathId, ").concat(i,`) {
  return path_`).concat(a[0].name,"_").concat(e,"(").concat(o,`);
}`);var s=a.map(function(l,d){return"    case ".concat(d,": return path_").concat(l.name,"_").concat(e,"(").concat(o,");")}).join(`
`);return"".concat(r," ").concat(t,"(int pathId, ").concat(i,`) {
  switch (pathId) {
`).concat(s,`
    default: return path_`).concat(a[0].name,"_").concat(e,"(").concat(o,`);
  }
}`)}function Sr(a){return Xu.map(function(n){return Yu(a,n)}).join(`

`)}function Ku(a){if(a.length===1)return`float queryExtremitySDF(int extremityId, vec2 uv, float lengthRatio, float widthRatio) {
  return extremity_`.concat(a[0].name,`(uv, lengthRatio, widthRatio);
}`);var n=a.map(function(t,e){return"    case ".concat(e,": return extremity_").concat(t.name,"(uv, lengthRatio, widthRatio);")}).join(`
`);return`float queryExtremitySDF(int extremityId, vec2 uv, float lengthRatio, float widthRatio) {
  switch (extremityId) {
`.concat(n,`
    default: return extremity_`).concat(a[0].name,`(uv, lengthRatio, widthRatio);
  }
}`)}function Zu(a){var n=[],t=V(a),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;n.push(Wu(r.name)),n.push(Ou(r.name))}}catch(s){t.e(s)}finally{t.f()}if(a.length===1)n.push(`
float queryFindSourceClampT(int pathId, vec2 source, float sourceSize, int sourceShapeId, float sourceRotateAlign, vec2 target, float margin) {
  return findSourceClampT_`.concat(a[0].name,`(source, sourceSize, sourceShapeId, sourceRotateAlign, target, margin);
}

float queryFindTargetClampT(int pathId, vec2 source, vec2 target, float targetSize, int targetShapeId, float targetRotateAlign, float margin) {
  return findTargetClampT_`).concat(a[0].name,`(source, target, targetSize, targetShapeId, targetRotateAlign, margin);
}`));else{var i=a.map(function(s,l){return"    case ".concat(l,": return findSourceClampT_").concat(s.name,"(source, sourceSize, sourceShapeId, sourceRotateAlign, target, margin);")}).join(`
`),o=a.map(function(s,l){return"    case ".concat(l,": return findTargetClampT_").concat(s.name,"(source, target, targetSize, targetShapeId, targetRotateAlign, margin);")}).join(`
`);n.push(`
float queryFindSourceClampT(int pathId, vec2 source, float sourceSize, int sourceShapeId, float sourceRotateAlign, vec2 target, float margin) {
  switch (pathId) {
`.concat(i,`
    default: return findSourceClampT_`).concat(a[0].name,`(source, sourceSize, sourceShapeId, sourceRotateAlign, target, margin);
  }
}

float queryFindTargetClampT(int pathId, vec2 source, vec2 target, float targetSize, int targetShapeId, float targetRotateAlign, float margin) {
  switch (pathId) {
`).concat(o,`
    default: return findTargetClampT_`).concat(a[0].name,`(source, target, targetSize, targetShapeId, targetRotateAlign, margin);
  }
}`))}return n.join(`

`)}function Qu(a,n,t,e,r){var i=nt([].concat(re(a),re(t))),o=Fn(i),s=on(e,r),l=Object.keys(s.offsets),d=function(C){var D=s.specs[C].size;return D===1?"float":"vec".concat(D)},u=l.map(function(T){return"".concat(d(T)," v_source_").concat(T,`;
`).concat(d(T)," v_target_").concat(T,";")}).join(`
`),c=tn(s,{varPrefix:"srcNodeAttr",baseTexelExpr:"srcIdx * u_layerAttributeTexelsPerNode",textureWidthUniform:"u_layerAttributeTextureWidth",textureSamplerUniform:"u_layerAttributeTexture",outputPrefix:"v_source_"}),f=tn(s,{varPrefix:"tgtNodeAttr",baseTexelExpr:"tgtIdx * u_layerAttributeTexelsPerNode",textureWidthUniform:"u_layerAttributeTextureWidth",textureSamplerUniform:"u_layerAttributeTexture",outputPrefix:"v_target_"}),h=l.map(function(T){return"".concat(d(T)," g_").concat(T,";")}).join(`
`),v=l.map(function(T){return"  g_".concat(T," = v_source_").concat(T,";")}).join(`
`),g=l.map(function(T){return"  g_".concat(T," = v_target_").concat(T,";")}).join(`
`),m=new Set,p=[],y=function(C){m.has(C.name)||(m.add(C.name),p.push("uniform ".concat(C.type," ").concat(C.name,";")))};a.forEach(function(T){return T.uniforms.forEach(y)}),n.forEach(function(T){return T.uniforms.forEach(y)});var x=n.map(function(T){return Ge(T.widthFactor)}).join(", "),S=sn(Math.max,Math,re(a.map(function(T){return T.minBodyLengthRatio||0}))),_=`#version 300 es

// Node and edge data textures
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_edgeDataTexture;
uniform int u_edgeDataTextureWidth;

// Edge attribute texture (for path-specific attributes like curvature)
`.concat(o.uniformDeclarations,`

// Node attribute texture (for node shape attributes)
uniform sampler2D u_layerAttributeTexture;
uniform int u_layerAttributeTextureWidth;
uniform int u_layerAttributeTexelsPerNode;

// Render params needed for clamping
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
uniform float u_minEdgeThickness;

// Edge-frame texture dimensions, for scattering each point to its texel
uniform float u_frameTextureWidth;
uniform float u_frameTextureHeight;

// Custom path/extremity uniforms
`).concat(p.join(`
`),`

// Path attribute varyings — assigned so path functions can read them as globals
`).concat(o.vertexVaryingDeclarations,`

// Node size varyings — read by path functions like loop
out float v_sourceNodeSize;
out float v_targetNodeSize;

// Node shape attributes per endpoint, and the ones querySDF reads
`).concat(u,`
`).concat(h,`

// Scattered output written to the edge-frame texel: [tStart, tEnd, straightenFactor, pathLength]
out vec4 v_clamp;

// Extremity width factor array (needed for extremityScale computation)
const float EXTREMITY_WIDTH_FACTORS[`).concat(n.length,"] = float[](").concat(x,`);

// Node-data fetch helpers (geometry texel + rotation-flags texel)
`).concat(pt,`
`).concat(Mt,`

// Shape SDFs for node boundary clamping
`).concat(tu(),`
`).concat(nu(new Set(l)),`

// Path functions
`).concat(Tr(a),`
`).concat(Sr(a),`
`).concat(Zu(a),`

void main() {
  // One point per edge-data row; the row index is the edge-frame texel target.
  int edgeIdx = gl_VertexID;
  int texel0Idx = edgeIdx * 2;
  int texel1Idx = edgeIdx * 2 + 1;
  ivec2 edgeTexCoord0 = ivec2(texel0Idx % u_edgeDataTextureWidth, texel0Idx / u_edgeDataTextureWidth);
  ivec2 edgeTexCoord1 = ivec2(texel1Idx % u_edgeDataTextureWidth, texel1Idx / u_edgeDataTextureWidth);
  vec4 edgeData0 = texelFetch(u_edgeDataTexture, edgeTexCoord0, 0);
  vec4 edgeData1 = texelFetch(u_edgeDataTexture, edgeTexCoord1, 0);

  int srcIdx = int(edgeData0.x);
  int tgtIdx = int(edgeData0.y);
  float a_thickness = edgeData0.z;
  float a_headLengthRatio = edgeData1.x;
  float a_tailLengthRatio = edgeData1.y;
  int pathId = int(edgeData1.z);
  int extremityPacked = int(edgeData1.w);
  int headId = extremityPacked >> 4;
  int tailId = extremityPacked & 15;

  // Fetch path/layer attributes and assign to path-function globals
`).concat(o.fetchCode,`
`).concat(o.varyingAssignments,`

  // Fetch node shape attributes for both endpoints
`).concat(c.fetchCode,`
`).concat(c.varyingAssignments,`
`).concat(f.fetchCode,`
`).concat(f.varyingAssignments,`

  // Fetch node geometry (texel 0) and rotation flags (texel 1).
  vec4 srcNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx);
  vec4 tgtNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx);

  vec2 a_source = srcNodeData.xy;
  vec2 a_target = tgtNodeData.xy;
  float a_sourceSize = srcNodeData.z;
  float a_targetSize = tgtNodeData.z;
  float a_sourceShapeId = srcNodeData.w;
  float a_targetShapeId = tgtNodeData.w;
  // Per-node rotation alignment (0 = viewport, 1 = graph), for boundary clamping.
  float a_sourceRotateAlign = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx).r;
  float a_targetRotateAlign = readNodeFlags(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx).r;

  v_sourceNodeSize = a_sourceSize;
  v_targetNodeSize = a_targetSize;

  float headLengthRatio = a_headLengthRatio;
  float tailLengthRatio = a_tailLengthRatio;
  float headWidthFactor = EXTREMITY_WIDTH_FACTORS[headId];
  float tailWidthFactor = EXTREMITY_WIDTH_FACTORS[tailId];
  float minBodyLengthRatio = `).concat(Ge(S),`;

  // Thickness in WebGL units (needed to compute clamping margin and extremity lengths)
  float pixelsThickness = max(a_thickness, u_minEdgeThickness * u_sizeRatio);
  float webGLThickness = pixelsThickness * u_correctionRatio / u_sizeRatio;

  // SDF clamping: find where the edge body meets the node boundaries. Always
  // searched (ungated) so labels get a true boundary clamp; the body re-applies
  // its extremity gating in-shader.
`).concat(v,`
  float tStart = queryFindSourceClampT(pathId, a_source, a_sourceSize, int(a_sourceShapeId), a_sourceRotateAlign, a_target, 0.0);
`).concat(g,`
  float tEnd = queryFindTargetClampT(pathId, a_source, a_target, a_targetSize, int(a_targetShapeId), a_targetRotateAlign, 0.0);

  // straightenFactor (frame .z) is consumed only by the body, which runs to the
  // node center when an extremity is absent. Derive the straightening math from
  // these gated clamps — not the ungated boundary ones above — so it matches the
  // geometry it drives. The ungated tStart/tEnd remain what labels read.
  float bodyTStart = tailLengthRatio > 0.0 ? tStart : 0.0;
  float bodyTEnd = headLengthRatio > 0.0 ? tEnd : 1.0;

  // Path length and zone boundaries (needed for straightening check)
  float pathLength = queryPathLength(pathId, a_source, a_target);
  float visibleLength = pathLength * (bodyTEnd - bodyTStart);

  float headLength = headLengthRatio * webGLThickness;
  float tailLength = tailLengthRatio * webGLThickness;
  float minBodyLength = minBodyLengthRatio * webGLThickness;

  float totalNeededLength = headLength + tailLength + minBodyLength;
  float extremityScale = 1.0;
  if (totalNeededLength > visibleLength && totalNeededLength > 0.0001) {
    extremityScale = visibleLength / totalNeededLength;
    headLength *= extremityScale;
    tailLength *= extremityScale;
  }

  float headLengthT = pathLength > 0.0001 ? headLength / pathLength : 0.0;
  float tailLengthT = pathLength > 0.0001 ? tailLength / pathLength : 0.0;

  float tTailEnd = bodyTStart + tailLengthT;
  float tHeadStart = bodyTEnd - headLengthT;
  if (tTailEnd > tHeadStart) {
    float mid = (bodyTStart + bodyTEnd) * 0.5;
    tTailEnd = mid;
    tHeadStart = mid;
  }

  // Straighten factor: blend toward straight line when path twists in extremity zones
  float straightenFactor = 0.0;
  {
    float maxDeviation = 0.0;
    if (tailLengthT > 0.0001) {
      vec2 tailTang = queryPathTangent(pathId, tTailEnd, a_source, a_target);
      vec2 tailChord = queryPathPosition(pathId, bodyTStart, a_source, a_target)
                     - queryPathPosition(pathId, tTailEnd, a_source, a_target);
      float tailChordLen = length(tailChord);
      if (tailChordLen > 0.0001) {
        maxDeviation = max(maxDeviation, 1.0 - dot(-tailTang, tailChord / tailChordLen));
      }
    }
    if (headLengthT > 0.0001) {
      vec2 headTang = queryPathTangent(pathId, tHeadStart, a_source, a_target);
      vec2 headChord = queryPathPosition(pathId, bodyTEnd, a_source, a_target)
                     - queryPathPosition(pathId, tHeadStart, a_source, a_target);
      float headChordLen = length(headChord);
      if (headChordLen > 0.0001) {
        maxDeviation = max(maxDeviation, 1.0 - dot(headTang, headChord / headChordLen));
      }
    }
    straightenFactor = smoothstep(0.035, 0.5, maxDeviation);
  }

  // When straightening, blend the ungated tStart/tEnd (the label-facing clamps)
  // toward straight-line clamp positions.
  if (straightenFactor > 0.001) {
    if (tailLengthRatio > 0.0) {
`).concat(v,`
      float srcExtent = a_sourceSize * u_correctionRatio / u_sizeRatio * 2.0;
      float srcEffective = 1.0 - u_correctionRatio / srcExtent;
      float srcCa = u_cameraAngle * (1.0 - a_sourceRotateAlign);
      mat2 srcRot = mat2(cos(srcCa), -sin(srcCa), sin(srcCa), cos(srcCa));
      float lo = 0.0, hi = 0.5;
      for (int i = 0; i < 12; i++) {
        float mid = (lo + hi) * 0.5;
        vec2 pos = mix(a_source, a_target, mid);
        vec2 localPos = srcRot * ((pos - a_source) / srcExtent);
        float sdf = querySDF(int(a_sourceShapeId), localPos, srcEffective);
        if (sdf < 0.0) lo = mid; else hi = mid;
      }
      tStart = mix(tStart, (lo + hi) * 0.5, straightenFactor);
    }
    if (headLengthRatio > 0.0) {
`).concat(g,`
      float tgtExtent = a_targetSize * u_correctionRatio / u_sizeRatio * 2.0;
      float tgtEffective = 1.0 - u_correctionRatio / tgtExtent;
      float tgtCa = u_cameraAngle * (1.0 - a_targetRotateAlign);
      mat2 tgtRot = mat2(cos(tgtCa), -sin(tgtCa), sin(tgtCa), cos(tgtCa));
      float lo = 0.5, hi = 1.0;
      for (int i = 0; i < 12; i++) {
        float mid = (lo + hi) * 0.5;
        vec2 pos = mix(a_source, a_target, mid);
        vec2 localPos = tgtRot * ((pos - a_target) / tgtExtent);
        float sdf = querySDF(int(a_targetShapeId), localPos, tgtEffective);
        if (sdf < 0.0) hi = mid; else lo = mid;
      }
      tEnd = mix(tEnd, (lo + hi) * 0.5, straightenFactor);
    }
  }

  v_clamp = vec4(tStart, tEnd, straightenFactor, pathLength);

  // Scatter this point to its edge's texel center in the frame texture.
  float x = mod(float(edgeIdx), u_frameTextureWidth);
  float y = floor(float(edgeIdx) / u_frameTextureWidth);
  vec2 ndc = (vec2(x, y) + 0.5) / vec2(u_frameTextureWidth, u_frameTextureHeight) * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  gl_PointSize = 1.0;
}
`);return _}var ba=0,So=1,xa=2;function Ju(a,n,t){var e=[];t&&(e.push([ba,0,-1],[ba,0,1]),e.push([ba,1,-1],[ba,1,1]));for(var r=0;r<=a;r++){var i=r/a;e.push([So,i,-1],[So,i,1])}return n&&(e.push([xa,0,-1],[xa,0,1]),e.push([xa,1,-1],[xa,1,1])),{data:e,attributes:[{name:"a_zone",size:1,type:Cn},{name:"a_zoneT",size:1,type:Cn},{name:"a_side",size:1,type:Cn}],verticesPerEdge:e.length}}function ec(a,n,t,e){var r=nt([].concat(re(a),re(t))),i=Fn(r),o=new Set(["u_matrix","u_sizeRatio","u_correctionRatio","u_zoomRatio","u_pixelRatio","u_cameraAngle","u_minEdgeThickness","u_pickingPadding","u_nodeDataTexture"]),s=new Set,l=[],d=function(p){!o.has(p.name)&&!s.has(p.name)&&(s.add(p.name),l.push("uniform ".concat(p.type," ").concat(p.name,";")))};a.forEach(function(m){return m.uniforms.forEach(d)}),n.forEach(function(m){return m.uniforms.forEach(d)}),t.forEach(function(m){return m.uniforms.forEach(d)});var u=e.map(function(m){var p=m.size===1?"float":"vec".concat(m.size);return"in ".concat(p," ").concat(m.name,";")}).join(`
`),c=n.map(function(m){return Ge(m.widthFactor)}).join(", "),f=sn(Math.max,Math,re(a.map(function(m){return m.minBodyLengthRatio||0}))),h=t.some(function(m){return m.needsNodeColors}),v=a.some(function(m){return m.needsNodeSize}),g=`#version 300 es

// Constant attributes (per vertex)
`.concat(u,`

// Per-edge attributes
// Edge data (source/target indices, thickness, extremity ratios, path/extremity IDs)
// is fetched from edge data texture via edge index
in float a_edgeIndex;   // Index into edge data texture
in vec4 a_color;        // Edge color
in vec4 a_id;           // Edge ID for picking
in float a_opacity;     // Edge opacity

// Standard uniforms
uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_zoomRatio;
uniform float u_pixelRatio;
uniform float u_cameraAngle;
uniform float u_minEdgeThickness;
#ifdef PICKING_MODE
uniform float u_pickingPadding;
#endif
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_edgeDataTexture;
uniform int u_edgeDataTextureWidth;
uniform sampler2D u_edgeFrameTexture;
uniform int u_edgeFrameTextureWidth;

// Edge path attribute texture uniforms
`).concat(i.uniformDeclarations,`

// Custom uniforms
`).concat(l.join(`
`),`

// Standard varyings
out vec4 v_color;
out float v_opacity;
out vec4 v_id;
out float v_thickness;       // Edge body thickness (in consistent units)
out float v_t;
out float v_tStart;
out float v_tEnd;
out float v_side;
out float v_antialiasingWidth;  // Anti-aliasing width (normalized: u_correctionRatio / thickness)
out vec2 v_source;
out vec2 v_target;
out float v_edgeLength;
`).concat(v?`
out float v_sourceNodeSize;  // Source node size (mirrored in labels/generator.ts as plain float)
out float v_targetNodeSize;  // Target node size (mirrored in labels/generator.ts as plain float)`:"",`
`).concat(h?`
out vec4 v_sourceColor;
out vec4 v_targetColor;`:"",`
// Zone varyings
out float v_zone;            // 0=tail, 1=body, 2=head
out float v_zoneT;           // Position within zone [0,1]
out float v_headLengthRatio; // Head length as ratio of thickness
out float v_tailLengthRatio; // Tail length as ratio of thickness
out float v_headWidthRatio;  // Head width factor
out float v_tailWidthRatio;  // Tail width factor

// Multi-path/extremity varyings
flat out int v_pathId;
flat out int v_headId;
flat out int v_tailId;

// Path/layer attribute varyings (fetched from edge attribute texture)
`).concat(i.vertexVaryingDeclarations,`

const float bias = 255.0 / 254.0;

// Width factor array for extremities (shared pool for head/tail)
const float EXTREMITY_WIDTH_FACTORS[`).concat(n.length,"] = float[](").concat(c,`);

// All path functions
`).concat(Tr(a),`

// Path selector functions
`).concat(Sr(a),`

// Node-data fetch helper (geometry texel of the two-texel node stride)
`).concat(pt,`
`).concat(h?du:"",`
// Per-edge clamp from the frame-pass (tStart, tEnd, straightenFactor, pathLength)
`).concat(rn,`

void main() {
  // Fetch edge data from edge texture (2 texels per edge)
  // Texel 0: sourceNodeIndex, targetNodeIndex, thickness, reserved
  // Texel 1: headLengthRatio, tailLengthRatio, pathId, (headId << 4) | tailId
  int edgeIdx = int(a_edgeIndex);

  // Hidden edges are flagged with a negative row by EdgeProgram.process(). Push
  // the whole primitive outside the clip volume: every vertex lands at the same
  // out-of-range position, so it is fully clipped and rasterizes nothing —
  // neither to the frame buffer nor to the picking buffer.
  if (edgeIdx < 0) {
    gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
    v_color = vec4(0.0);
    v_id = vec4(0.0);
    return;
  }

  int texel0Idx = edgeIdx * 2;
  int texel1Idx = edgeIdx * 2 + 1;
  ivec2 edgeTexCoord0 = ivec2(texel0Idx % u_edgeDataTextureWidth, texel0Idx / u_edgeDataTextureWidth);
  ivec2 edgeTexCoord1 = ivec2(texel1Idx % u_edgeDataTextureWidth, texel1Idx / u_edgeDataTextureWidth);
  vec4 edgeData0 = texelFetch(u_edgeDataTexture, edgeTexCoord0, 0);
  vec4 edgeData1 = texelFetch(u_edgeDataTexture, edgeTexCoord1, 0);

  // Unpack edge data
  int srcIdx = int(edgeData0.x);
  int tgtIdx = int(edgeData0.y);
  float a_thickness = edgeData0.z;
  // edgeData0.w is now reserved (curvature moved to path attribute texture)
  float a_headLengthRatio = edgeData1.x;
  float a_tailLengthRatio = edgeData1.y;
  int pathId = int(edgeData1.z);
  int extremityPacked = int(edgeData1.w);
  int headId = extremityPacked >> 4;
  int tailId = extremityPacked & 15;

  // Fetch path/layer attributes from edge attribute texture
`).concat(i.fetchCode,`

  // Assign path/layer attribute varyings
`).concat(i.varyingAssignments,`

  // Fetch source and target node geometry (texel 0 of the two-texel node stride)
  vec4 srcNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx);
  vec4 tgtNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx);

  vec2 a_source = srcNodeData.xy;
  vec2 a_target = tgtNodeData.xy;
`).concat(v?`
  // Assign node size varyings early (path functions like loops need them during clamping)
  v_sourceNodeSize = srcNodeData.z;
  v_targetNodeSize = tgtNodeData.z;`:"",`
`).concat(h?`
  v_sourceColor = readNodeColor(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx);
  v_targetColor = readNodeColor(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx);`:"",`

  // Convert thickness to WebGL units
  float minThickness = u_minEdgeThickness;
  float pixelsThickness = max(a_thickness, minThickness * u_sizeRatio);
  float webGLThickness = pixelsThickness * u_correctionRatio / u_sizeRatio;

  // Extremity parameters from ID lookups (shared pool)
  float headLengthRatio = a_headLengthRatio;
  float tailLengthRatio = a_tailLengthRatio;
  float headWidthFactor = EXTREMITY_WIDTH_FACTORS[headId];
  float tailWidthFactor = EXTREMITY_WIDTH_FACTORS[tailId];
  float minBodyLengthRatio = `).concat(Ge(f),`;

  // Per-edge values from the frame-pass texture (read by edge index).
  // tStart/tEnd are the ungated boundary clamps: re-apply the body's extremity
  // gating here (no extremity → body runs to the node center, 0/1).
  vec4 frameClamp = readFrameTexel(u_edgeFrameTexture, u_edgeFrameTextureWidth, edgeIdx);
  float tStart           = a_tailLengthRatio > 0.0 ? frameClamp.x : 0.0;
  float tEnd             = a_headLengthRatio > 0.0 ? frameClamp.y : 1.0;
  float straightenFactor = frameClamp.z;
  float pathLength       = frameClamp.w;

  // Anti-aliasing width (~1 pixel, normalized by thickness)
  float antialiasingWidth = u_correctionRatio / webGLThickness;

  float visibleLength = pathLength * (tEnd - tStart);

  // Compute extremity lengths in world units
  float headLength = headLengthRatio * webGLThickness;
  float tailLength = tailLengthRatio * webGLThickness;
  float minBodyLength = minBodyLengthRatio * webGLThickness;

  // Handle short edges: scale down extremities if needed
  float totalNeededLength = headLength + tailLength + minBodyLength;
  float extremityScale = 1.0;
  if (totalNeededLength > visibleLength && totalNeededLength > 0.0001) {
    extremityScale = visibleLength / totalNeededLength;
    headLength *= extremityScale;
    tailLength *= extremityScale;
  }

  // Convert lengths to t-values
  float headLengthT = pathLength > 0.0001 ? headLength / pathLength : 0.0;
  float tailLengthT = pathLength > 0.0001 ? tailLength / pathLength : 0.0;

  // Zone boundaries in t-space
  float tTailEnd = tStart + tailLengthT;
  float tHeadStart = tEnd - headLengthT;

  // Ensure body has non-negative length
  if (tTailEnd > tHeadStart) {
    float mid = (tStart + tEnd) * 0.5;
    tTailEnd = mid;
    tHeadStart = mid;
  }

  // Convert to webGL units for geometry expansion
  float aaWidthWebGL = antialiasingWidth * webGLThickness;

  // Extra geometry width for picking padding (0 in visual mode)
  #ifdef PICKING_MODE
    float pickingPaddingWebGL = u_pickingPadding * u_correctionRatio;
  #else
    float pickingPaddingWebGL = 0.0;
  #endif

  // Straight-line direction and normal (for blending when straightenFactor > 0)
  vec2 straightDir = length(a_target - a_source) > 0.0001
    ? normalize(a_target - a_source) : vec2(1.0, 0.0);
  vec2 straightNormal = vec2(-straightDir.y, straightDir.x);

  // Zone-based vertex processing using path selectors
  vec2 position;
  vec2 normal;
  float t;
  float zone = a_zone;
  float zoneT = a_zoneT;
  float side = a_side;

  // Scaled extremity width factors (geometry must be at least as wide as body)
  float scaledTailWidth = max(tailWidthFactor * extremityScale, 1.0);
  float scaledHeadWidth = max(headWidthFactor * extremityScale, 1.0);

  if (zone < 0.5) {
    // TAIL ZONE: rectangular quad with scaled width
    vec2 tang = queryPathTangent(pathId, tTailEnd, a_source, a_target);
    normal = vec2(-tang.y, tang.x);
    vec2 centerPos = mix(queryPathPosition(pathId, tStart, a_source, a_target),
                         queryPathPosition(pathId, tTailEnd, a_source, a_target), zoneT);
    float halfWidth = webGLThickness * scaledTailWidth * 0.5 + aaWidthWebGL + pickingPaddingWebGL;
    position = centerPos + normal * side * halfWidth;
    t = mix(tStart, tTailEnd, zoneT);

  } else if (zone < 1.5) {
    // BODY ZONE: follows path curvature with width = 1.0
    t = mix(tTailEnd, tHeadStart, zoneT);
    normal = queryPathNormal(pathId, t, a_source, a_target);
    float halfWidth = webGLThickness * 0.5 + aaWidthWebGL + pickingPaddingWebGL;
    position = queryPathPosition(pathId, t, a_source, a_target) + normal * side * halfWidth;

  } else {
    // HEAD ZONE: rectangular quad with scaled width
    vec2 tang = queryPathTangent(pathId, tHeadStart, a_source, a_target);
    normal = vec2(-tang.y, tang.x);
    vec2 centerPos = mix(queryPathPosition(pathId, tHeadStart, a_source, a_target),
                         queryPathPosition(pathId, tEnd, a_source, a_target), zoneT);
    float halfWidth = webGLThickness * scaledHeadWidth * 0.5 + aaWidthWebGL + pickingPaddingWebGL;
    position = centerPos + normal * side * halfWidth;
    t = mix(tHeadStart, tEnd, zoneT);
  }

  // Blend toward straight line based on path twist in extremity zones
  if (straightenFactor > 0.001) {
    float zoneWidth = zone < 0.5 ? webGLThickness * scaledTailWidth * 0.5 + aaWidthWebGL + pickingPaddingWebGL :
                      zone < 1.5 ? webGLThickness * 0.5 + aaWidthWebGL + pickingPaddingWebGL :
                      webGLThickness * scaledHeadWidth * 0.5 + aaWidthWebGL + pickingPaddingWebGL;
    vec2 straightPos = mix(a_source, a_target, t) + straightNormal * side * zoneWidth;
    position = mix(position, straightPos, straightenFactor);
  }

  gl_Position = vec4((u_matrix * vec3(position, 1.0)).xy, 0.0, 1.0);

  // Pass varyings to fragment shader
  v_color = a_color;
  v_color.a *= bias;
  v_opacity = a_opacity;
  v_id = a_id;
  v_thickness = webGLThickness;
  v_t = t;
  v_tStart = tStart;
  v_tEnd = tEnd;
  v_side = side;
  v_antialiasingWidth = antialiasingWidth;
  v_source = a_source;
  v_target = a_target;
  v_edgeLength = pathLength;

  // Zone varyings
  v_zone = zone;
  v_zoneT = zoneT;
  v_headLengthRatio = headLengthRatio * extremityScale;
  v_tailLengthRatio = tailLengthRatio * extremityScale;
  // Scale extremity width proportionally with length when crushed
  v_headWidthRatio = headWidthFactor * extremityScale;
  v_tailWidthRatio = tailWidthFactor * extremityScale;

  // Multi-path varyings
  v_pathId = pathId;
  v_headId = headId;
  v_tailId = tailId;
}
`);return g}function tc(a,n,t,e){var r=nt([].concat(re(a),re(t))),i=Fn(r),o=new Set(["u_matrix","u_sizeRatio","u_correctionRatio","u_zoomRatio","u_pixelRatio","u_cameraAngle","u_minEdgeThickness","u_pickingPadding"]),s=new Set,l=[],d=function(y){!o.has(y.name)&&!s.has(y.name)&&(s.add(y.name),l.push("uniform ".concat(y.type," ").concat(y.name,";")))};a.forEach(function(p){return p.uniforms.forEach(d)}),n.forEach(function(p){return p.uniforms.forEach(d)}),t.forEach(function(p){return p.uniforms.forEach(d)});var u=n.map(function(p){var y;return Ge((y=p.baseRatio)!==null&&y!==void 0?y:.5)}).join(", "),c=function(y){var x,S;return n.length>1?"EXTREMITY_BASE_RATIOS[".concat(y,"]"):Ge((x=(S=n[0])===null||S===void 0?void 0:S.baseRatio)!==null&&x!==void 0?x:.5)},f=n.some(function(p){return gt(p.length)?!0:p.length>0}),h=t.some(function(p){return p.needsNodeColors}),v=a.some(function(p){return p.needsNodeSize}),g=t.map(function(p,y){return"  // Layer ".concat(y+1,": ").concat(p.name,`
  color = blendOver(color, layer_`).concat(p.name,"(context));")}).join(`

`),m=`#version 300 es
precision highp float;

// Standard varyings
in vec4 v_color;
in float v_opacity;
in vec4 v_id;
in float v_thickness;       // Edge body thickness
in float v_t;
in float v_tStart;
in float v_tEnd;
in float v_side;
in float v_antialiasingWidth;  // Anti-aliasing width (normalized: u_correctionRatio / thickness)
in vec2 v_source;
in vec2 v_target;
in float v_edgeLength;
`.concat(v?`
in float v_sourceNodeSize;   // Source node size (mirrored in labels/generator.ts as plain float)
in float v_targetNodeSize;   // Target node size (mirrored in labels/generator.ts as plain float)`:"",`
`).concat(h?`
in vec4 v_sourceColor;
in vec4 v_targetColor;`:"",`
// Zone varyings
in float v_zone;            // 0=tail, 1=body, 2=head
in float v_zoneT;           // Position within zone [0,1]
in float v_headLengthRatio; // Head length as ratio of thickness (scaled for short edges)
in float v_tailLengthRatio; // Tail length as ratio of thickness (scaled for short edges)
in float v_headWidthRatio;  // Head width factor
in float v_tailWidthRatio;  // Tail width factor

// Multi-path/extremity varyings
flat in int v_pathId;
flat in int v_headId;
flat in int v_tailId;

// Path/layer attribute varyings (from vertex shader texture fetch)
`).concat(i.fragmentVaryingDeclarations,`

// Standard uniforms (needed by some path types)
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_cameraAngle;
#ifdef PICKING_MODE
uniform float u_pickingPadding;
#endif

// Custom uniforms
`).concat(l.join(`
`),`

// Fragment output (single target - picking handled via separate pass)
out vec4 fragColor;

`).concat(n.length>1?`// Base ratio array for extremities (shared pool for head/tail)
const float EXTREMITY_BASE_RATIOS[`.concat(n.length,"] = float[](").concat(u,");"):"",`

// EdgeContext struct
struct EdgeContext {
  float t;                   // Position along path [0, 1]
  float sdf;                 // Signed distance from centerline
  vec2 position;             // World position
  vec2 tangent;              // Path tangent
  vec2 normal;               // Path normal
  float thickness;           // Edge thickness
  float aaWidth;             // Anti-aliasing width
  float edgeLength;          // Total path length
  float tStart;              // Clamped start t
  float tEnd;                // Clamped end t
  float distanceFromSource;  // Arc distance from source
  float distanceToTarget;    // Arc distance to target
};

EdgeContext context;

// Alpha "over" compositing for layer blending
vec4 blendOver(vec4 bg, vec4 fg) {
  float a = fg.a;
  return vec4(mix(bg.rgb, fg.rgb, a), bg.a + a * (1.0 - bg.a));
}

// All path functions
`).concat(Tr(a),`

// Path selector functions
`).concat(Sr(a),`

// All extremity functions
`).concat(ju(n),`

// Extremity SDF selector (shared pool for head/tail)
`).concat(Ku(n),`

// Layer functions
`).concat(t.map(function(p){return p.glsl}).join(`

`),`

// Helper: Compute arc length using path selector
float computeArcLengthMulti(int pathId, float t0, float t1, vec2 source, vec2 target, int samples) {
  float arcLen = 0.0;
  vec2 prev = queryPathPosition(pathId, t0, source, target);
  for (int i = 1; i <= samples; i++) {
    float t = t0 + (t1 - t0) * float(i) / float(samples);
    vec2 curr = queryPathPosition(pathId, t, source, target);
    arcLen += length(curr - prev);
    prev = curr;
  }
  return arcLen;
}

void main() {
  // Compute normalized t within visible edge (0 = start, 1 = end)
  float tNorm = (v_t - v_tStart) / max(v_tEnd - v_tStart, 0.0001);

  // Edge body half-thickness
  float halfThickness = v_thickness * 0.5;

  // Convert normalized AA width to webGL units (~1 pixel)
  float aaWidthWebGL = v_antialiasingWidth * v_thickness;

  // Distance from centerline based on v_side interpolation
  float zoneWidthFactor = v_zone < 0.5 ? v_tailWidthRatio :
                          v_zone < 1.5 ? 1.0 :
                          v_headWidthRatio;
  // In PICKING_MODE, inflate halfGeometryWidth to match the inflated vertex geometry
  #ifdef PICKING_MODE
    float halfGeometryWidth = halfThickness * zoneWidthFactor + aaWidthWebGL + u_pickingPadding * aaWidthWebGL;
  #else
    float halfGeometryWidth = halfThickness * zoneWidthFactor + aaWidthWebGL;
  #endif
  float distFromCenter = abs(v_side) * halfGeometryWidth;

  // Populate EdgeContext (for layer functions)
  context.t = tNorm;
  context.sdf = distFromCenter - halfThickness;
  context.position = queryPathPosition(v_pathId, v_t, v_source, v_target);
  context.tangent = queryPathTangent(v_pathId, v_t, v_source, v_target);
  context.normal = vec2(-context.tangent.y, context.tangent.x);
  context.thickness = v_thickness;
  context.aaWidth = aaWidthWebGL;
  context.edgeLength = v_edgeLength;
  context.tStart = v_tStart;
  context.tEnd = v_tEnd;

  // Compute arc distances
  float visibleLength = v_edgeLength * (v_tEnd - v_tStart);
  float pathT = v_t;
  float pathTNorm = tNorm;
`).concat(a.every(function(p){return p.linearParameterization})?`  // All paths have linear parameterization: t maps directly to arc distance
  context.distanceFromSource = pathTNorm * visibleLength;
  context.distanceToTarget = (1.0 - pathTNorm) * visibleLength;`:a.every(function(p){return!p.linearParameterization})?`  // No paths have linear parameterization: use numerical integration
  context.distanceFromSource = computeArcLengthMulti(v_pathId, v_tStart, pathT, v_source, v_target, 16);
  context.distanceToTarget = computeArcLengthMulti(v_pathId, pathT, v_tEnd, v_source, v_target, 16);`:`  // Mixed parameterization: use analytical for linear paths, numerical for others
  if (`.concat(a.filter(function(p){return p.linearParameterization}).map(function(p){return"v_pathId == ".concat(a.indexOf(p))}).join(" || "),`) {
    context.distanceFromSource = pathTNorm * visibleLength;
    context.distanceToTarget = (1.0 - pathTNorm) * visibleLength;
  } else {
    context.distanceFromSource = computeArcLengthMulti(v_pathId, v_tStart, pathT, v_source, v_target, 16);
    context.distanceToTarget = computeArcLengthMulti(v_pathId, pathT, v_tEnd, v_source, v_target, 16);
  }`),`

  // Compute SDF based on zone using extremity selector (shared pool)
  float bodySDF = distFromCenter - halfThickness;
  float finalSDF;

`).concat(f?`  // Base ratios, from baseRatioLookup
  float headBaseRatio = `.concat(c("v_headId"),`;
  float tailBaseRatio = `).concat(c("v_tailId"),`;

  if (v_zone < 0.5) {
    // TAIL ZONE: v_zoneT goes 0 (tip) to 1 (base)
    vec2 uv = vec2((1.0 - v_zoneT) * v_tailLengthRatio, v_side * v_tailWidthRatio * 0.5);
    float tailSDF = queryExtremitySDF(v_tailId, uv, v_tailLengthRatio, v_tailWidthRatio) * v_thickness;

    // Apply union only near base (v_zoneT > 1 - baseRatio)
    if (v_zoneT > 1.0 - tailBaseRatio) {
      finalSDF = min(tailSDF, bodySDF);
    } else {
      finalSDF = tailSDF;
    }
  } else if (v_zone < 1.5) {
    // BODY ZONE: distance from centerline
    finalSDF = bodySDF;
  } else {
    // HEAD ZONE: v_zoneT goes 0 (base) to 1 (tip)
    vec2 uv = vec2(v_zoneT * v_headLengthRatio, v_side * v_headWidthRatio * 0.5);
    float headSDF = queryExtremitySDF(v_headId, uv, v_headLengthRatio, v_headWidthRatio) * v_thickness;

    // Apply union only near base (v_zoneT < baseRatio)
    if (v_zoneT < headBaseRatio) {
      finalSDF = min(headSDF, bodySDF);
    } else {
      finalSDF = headSDF;
    }
  }`):`  // No extremity draws tail/head geometry, so every vertex is body zone.
  finalSDF = bodySDF;`,`

  #ifdef PICKING_MODE
    // Picking pass: output edge ID for pixels within the picking area
    if (finalSDF > u_pickingPadding * aaWidthWebGL) discard;
    fragColor = v_id;
  #else
`).concat(e?`    // Visual pass: anti-aliased edge with layers, edge opacity applied once
    float alpha = smoothstep(aaWidthWebGL, -aaWidthWebGL, finalSDF) * v_opacity;`:`    // Visual pass: hard-edged (no anti-aliasing gradient) edge with layers, edge opacity applied once
    float alpha = (finalSDF < 0.0 ? 1.0 : 0.0) * v_opacity;`,`
    if (alpha < 0.01) discard;

    // Apply layers sequentially with "over" compositing
    vec4 color = vec4(0.0);

`).concat(g,`

    // Mix with transparent to fade both color AND alpha (pre-multiplied alpha for correct blending)
    fragColor = mix(vec4(0.0), color, alpha);
  #endif
}
`);return m}function nc(a,n,t){var e=gt(n.length)?!0:n.length>0,r=gt(t.length)?!0:t.length>0;if(a.generateConstantData){var i=a.generateConstantData();return{data:i.data,attributes:i.attributes,verticesPerEdge:i.verticesPerEdge}}return Ju(a.segments,e,r)}function Eo(a){var n,t=$o(a),e=t.paths,r=t.extremities,i=t.layers,o=(n=a.antialias)!==null&&n!==void 0?n:!0,s=new Map,l=new Map,d=new Map,u=V(e),c;try{for(u.s();!(c=u.n()).done;){var f=c.value,h=V(r),v;try{for(h.s();!(v=h.n()).done;){var g=v.value,m=V(r),p;try{for(m.s();!(p=m.n()).done;){var y=p.value,x="".concat(f.name,":").concat(g.name,":").concat(y.name),S=nc(f,g,y);s.set(x,S.verticesPerEdge),l.set(x,S.data);var _=V(S.attributes),T;try{for(_.s();!(T=_.n()).done;){var C=T.value;d.has(C.name)||d.set(C.name,C)}}catch(J){_.e(J)}finally{_.f()}}}catch(J){m.e(J)}finally{m.f()}}}catch(J){h.e(J)}finally{h.f()}}}catch(J){u.e(J)}finally{u.f()}var D=Array.from(d.values()),P={};D.forEach(function(J,ue){P[J.name]=ue});var k=0,I="",L=V(s),G;try{for(L.s();!(G=L.n()).done;){var A=Se(G.value,2),R=A[0],z=A[1];z>k&&(k=z,I=R)}}catch(J){L.e(J)}finally{L.f()}var B=l.get(I)||[],M=I.split(":"),W=Se(M,1),H=W[0],Y=e.find(function(J){return J.name===H}),ee=[];Y!=null&&Y.generateConstantData?ee=Y.generateConstantData().attributes:ee=[{name:"a_zone"},{name:"a_zoneT"},{name:"a_side"}];var he=B.map(function(J){var ue=new Array(D.length).fill(0);return ee.forEach(function(Re,le){var Ne=P[Re.name];Ne!==void 0&&le<J.length&&(ue[Ne]=J[le])}),ue});return{vertexShader:ec(e,r,i,D),fragmentShader:tc(e,r,i,o),uniforms:qu(e,r,i),attributes:ac(),verticesPerEdge:k,constantData:he,constantAttributes:D,vertexCountsPerCombination:s,constantDataPerCombination:l}}function ac(a,n,t){return[{name:"a_edgeIndex",size:1,type:Cn},{name:"a_color",size:4,type:To,normalized:!0},{name:"a_id",size:4,type:To,normalized:!0},{name:"a_opacity",size:1,type:Cn}]}var rc=`#version 300 es
precision highp float;

in vec4 v_clamp;

// RGBA32F target: stores (tStart, tEnd, straightenFactor, pathLength).
out vec4 fragColor;

void main() {
  fragColor = v_clamp;
}
`,ic=(function(){function a(n,t){ye(this,a),E(this,"uniformLocations",{});var e=t.paths,r=t.extremities,i=t.layers,o=t.nodeShapes,s=t.nodeLayers;this.gl=n,this.hasAttributeData=nt([].concat(re(e),re(i))).floatsPerItem>0,this.hasNodeAttributeData=Object.keys(on(o,s).offsets).length>0,this.vertexShader=gr(n,Qu(e,r,i,o,s)),this.fragmentShader=pr(n,rc),this.program=vr(n,[this.vertexShader,this.fragmentShader]);var l=new Set;this.customUniforms=[];for(var d=0,u=[].concat(re(e),re(r));d<u.length;d++){var c=u[d],f=V(c.uniforms),h;try{for(f.s();!(h=f.n()).done;){var v=h.value;l.has(v.name)||(l.add(v.name),this.customUniforms.push(v))}}catch(x){f.e(x)}finally{f.f()}}var g=["u_sizeRatio","u_correctionRatio","u_cameraAngle","u_minEdgeThickness","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_edgeDataTexture","u_edgeDataTextureWidth","u_edgeAttributeTexture","u_edgeAttributeTextureWidth","u_edgeAttributeTexelsPerEdge","u_layerAttributeTexture","u_layerAttributeTextureWidth","u_layerAttributeTexelsPerNode","u_frameTextureWidth","u_frameTextureHeight"].concat(re(this.customUniforms.map(function(x){return x.name}))),m=V(g),p;try{for(m.s();!(p=m.n()).done;){var y=p.value;this.uniformLocations[y]=n.getUniformLocation(this.program,y)}}catch(x){m.e(x)}finally{m.f()}this.vao=n.createVertexArray()}return be(a,[{key:"run",value:function(t,e,r,i,o){if(r!==0){var s=this.gl,l=this.uniformLocations;s.useProgram(this.program),s.bindVertexArray(this.vao),l.u_sizeRatio&&s.uniform1f(l.u_sizeRatio,t.sizeRatio),l.u_correctionRatio&&s.uniform1f(l.u_correctionRatio,t.correctionRatio),l.u_cameraAngle&&s.uniform1f(l.u_cameraAngle,t.cameraAngle),l.u_minEdgeThickness&&s.uniform1f(l.u_minEdgeThickness,t.minEdgeThickness),l.u_nodeDataTexture&&s.uniform1i(l.u_nodeDataTexture,t.nodeDataTextureUnit),l.u_nodeDataTextureWidth&&s.uniform1i(l.u_nodeDataTextureWidth,t.nodeDataTextureWidth),l.u_minNodeSize&&s.uniform1f(l.u_minNodeSize,t.minNodeSize*t.sizeRatio),l.u_edgeDataTexture&&s.uniform1i(l.u_edgeDataTexture,t.edgeDataTextureUnit),l.u_edgeDataTextureWidth&&s.uniform1i(l.u_edgeDataTextureWidth,t.edgeDataTextureWidth),l.u_frameTextureWidth&&s.uniform1f(l.u_frameTextureWidth,e.getTextureWidth()),l.u_frameTextureHeight&&s.uniform1f(l.u_frameTextureHeight,e.getTextureHeight()),this.hasAttributeData&&i&&(i.bind(Tt),l.u_edgeAttributeTexture&&s.uniform1i(l.u_edgeAttributeTexture,Tt),l.u_edgeAttributeTextureWidth&&s.uniform1i(l.u_edgeAttributeTextureWidth,i.getTextureWidth()),l.u_edgeAttributeTexelsPerEdge&&s.uniform1i(l.u_edgeAttributeTexelsPerEdge,i.getTexelsPerItem())),this.hasNodeAttributeData&&o&&(o.bind(_t),l.u_layerAttributeTexture&&s.uniform1i(l.u_layerAttributeTexture,_t),l.u_layerAttributeTextureWidth&&s.uniform1i(l.u_layerAttributeTextureWidth,o.getTextureWidth()),l.u_layerAttributeTexelsPerNode&&s.uniform1i(l.u_layerAttributeTexelsPerNode,o.getTexelsPerItem()));var d=V(this.customUniforms),u;try{for(d.s();!(u=d.n()).done;){var c=u.value;xr(s,this.uniformLocations[c.name],c)}}catch(f){d.e(f)}finally{d.f()}e.bindAsRenderTarget(),s.disable(s.BLEND),s.disable(s.DEPTH_TEST),s.drawArrays(s.POINTS,0,r),s.bindFramebuffer(s.FRAMEBUFFER,null),s.bindVertexArray(null)}}},{key:"kill",value:function(){var t=this.gl;t.deleteProgram(this.program),t.deleteShader(this.vertexShader),t.deleteShader(this.fragmentShader),t.deleteVertexArray(this.vao)}}])})();function Dn(a,n,t,e,r,i){if(a.length===1)return"".concat(e," ").concat(n,"(int pathId, ").concat(r,`) {
  return path_`).concat(a[0].name,"_").concat(t,"(").concat(i,`);
}`);var o=a.map(function(s,l){return"    case ".concat(l,": return path_").concat(s.name,"_").concat(t,"(").concat(i,");")}).join(`
`);return"".concat(e," ").concat(n,"(int pathId, ").concat(r,`) {
  switch (pathId) {
`).concat(o,`
    default: return path_`).concat(a[0].name,"_").concat(t,"(").concat(i,`);
  }
}`)}var oc=`
vec3 computeEdgeLabelBodyBounds(
  float tStart, float tEnd, float pathLength,
  float webGLThickness, float headLengthRatio, float tailLengthRatio
) {
  float visibleLength = pathLength * (tEnd - tStart);

  float headLength = headLengthRatio * webGLThickness;
  float tailLength = tailLengthRatio * webGLThickness;
  float totalNeededLength = headLength + tailLength;
  if (totalNeededLength > visibleLength && totalNeededLength > 0.0001) {
    float extremityScale = visibleLength / totalNeededLength;
    headLength *= extremityScale;
    tailLength *= extremityScale;
  }

  float bodyStartDist = tStart * pathLength + tailLength;
  float bodyEndDist = tEnd * pathLength - headLength;
  return vec3(bodyStartDist, bodyEndDist, max(bodyEndDist - bodyStartDist, 0.0));
}
`;function sc(a,n){var t=Ge(a),e=Ge(n);return`
float computeEdgeLabelAlpha(float bodyLength, float textWidthWebGL) {
  float ratio = textWidthWebGL > 0.0001 ? min(bodyLength / textWidthWebGL, 1.0) : 1.0;
  if (ratio < `.concat(t,`) return 0.0;
  if (ratio < `).concat(e,") return (ratio - ").concat(t,") / (").concat(e," - ").concat(t,`);
  return 1.0;
}
`)}var lc=`
float computeEdgeLabelScreenDir(int pathId, float t, vec2 source, vec2 target, mat3 matrix) {
  vec2 tangent = queryPathTangent(pathId, t, source, target);
  return (matrix * vec3(tangent, 0.0)).x < 0.0 ? -1.0 : 1.0;
}
`,dc=`
float computeEdgeLabelPerpOffset(
  float positionMode,
  float halfThickness, float marginWebGL, float halfTextHeight,
  float readingSign, float screenDir
) {
  float magnitude = halfThickness + marginWebGL + halfTextHeight;
  if (positionMode == 1.0) return magnitude * readingSign;
  if (positionMode == 2.0) return -magnitude * readingSign;
  if (positionMode == 3.0) return magnitude * screenDir;
  return 0.0;
}
`;function qo(a){var n=a.paths,t=a.minVisibilityThreshold,e=a.fullVisibilityThreshold,r=n.some(function(s){return s.hasSharpCorners}),i=n.map(function(s){return"// --- Path: ".concat(s.name,` ---
`).concat(s.glsl,`

// Tangent/normal functions: analytical if provided, otherwise numerical
`).concat(s.analyticalTangentGlsl||Uo(s.name),`

// Auto-generated fallbacks for any missing path functions
`).concat(Ho(s.name,s.glsl),`

// Corner skip helpers (for paths with sharp corners like step/taxi)
`).concat(s.cornerSkipGlsl||"",`
`)}).join(`
`),o=r?`// Corner function selectors (only some paths have sharp corners)
vec2 queryGetCornerTs(int pathId, vec2 source, vec2 target) {
  switch (pathId) {
`.concat(n.map(function(s,l){return s.hasSharpCorners?"    case ".concat(l,": return path_").concat(s.name,"_getCornerTs(source, target);"):"    case ".concat(l,": return vec2(-1.0, -1.0); // No corners for ").concat(s.name)}).join(`
`),`
    default: return vec2(-1.0, -1.0);
  }
}

vec2 queryGetCornerConcavity(int pathId, vec2 source, vec2 target, float perpOffset) {
  switch (pathId) {
`).concat(n.map(function(s,l){return s.hasSharpCorners?"    case ".concat(l,": return path_").concat(s.name,"_getCornerConcavity(source, target, perpOffset);"):"    case ".concat(l,": return vec2(0.0, 0.0); // No corners for ").concat(s.name)}).join(`
`),`
    default: return vec2(0.0, 0.0);
  }
}`):"";return`
// ============================================================================
// Node data fetch (geometry texel) and per-edge clamp fetch (edge-frame texture)
// ============================================================================

`.concat(pt,`
`).concat(rn,`

// ============================================================================
// Path Functions (one block per path)
// ============================================================================

`).concat(i,`

// ============================================================================
// Path Query Selectors (dispatch by pathId)
// ============================================================================

`).concat(Dn(n,"queryPathPosition","position","vec2","float t, vec2 source, vec2 target","t, source, target"),`

`).concat(Dn(n,"queryPathTangent","tangent","vec2","float t, vec2 source, vec2 target","t, source, target"),`

`).concat(Dn(n,"queryPathNormal","normal","vec2","float t, vec2 source, vec2 target","t, source, target"),`

`).concat(Dn(n,"queryPathLength","length","float","vec2 source, vec2 target","source, target"),`

`).concat(Dn(n,"queryPathTAtDistance","t_at_distance","float","float dist, vec2 source, vec2 target","dist, source, target"),`

`).concat(o,`

// ============================================================================
// Shared helpers (body bounds, alpha ramp, screen direction, perpendicular offset)
// ============================================================================

`).concat(oc,`
`).concat(sc(t,e),`
`).concat(lc,`
`).concat(dc,`
`)}var uc=lt.fontSize,cc=new Map,jo=24,wo=(jo+1)*2;function hc(a){var n=a.paths,t=a.fontSizeMode,e=a.headLengthRatio,r=a.tailLengthRatio,i=a.minVisibilityThreshold,o=a.fullVisibilityThreshold,s=a.keepUpright,l=t==="scaled",d=Pt(),u=nt([].concat(re(n),[d])),c=Fn(u),f=`#version 300 es

// Per-instance attributes
in float a_edgeIndex;
in float a_edgeAttrIndex;
in float a_baseFontSize;
in float a_totalTextWidth;
in float a_positionMode;
in float a_margin;
in float a_padding;
in vec4 a_color;
in vec4 a_id;

// Per-vertex (constant) attribute: strip vertex index
in float a_vertexIndex;

uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_pixelRatio;
uniform float u_cameraAngle;
uniform vec2 u_resolution;
uniform sampler2D u_nodeDataTexture;
uniform int u_nodeDataTextureWidth;
uniform sampler2D u_edgeDataTexture;
uniform int u_edgeDataTextureWidth;
uniform sampler2D u_edgeFrameTexture; // Per-edge clamp (tStart, tEnd, straightenFactor, pathLength)
uniform int u_edgeFrameTextureWidth;
`.concat(l?"uniform float u_zoomSizeRatio;":"",`

`).concat(c.uniformDeclarations,`

out vec4 v_color;
out vec4 v_id;
out float v_alphaModifier;

const float ATLAS_FONT_SIZE = `).concat(Ge(uc),`;
const float HEAD_RATIO = `).concat(Ge(e),`;
const float TAIL_RATIO = `).concat(Ge(r),`;
const int RIBBON_SEGMENTS = `).concat(jo,`;

// Path attribute varyings (declared as plain locals since this shader has no FS inputs for them)
`).concat(c.vertexVaryingDeclarations.replace(/out /g,""),`

// Node size variables used by some path functions (self-loops, etc.)
float v_sourceNodeSize;
float v_targetNodeSize;

// Shared preamble: shape SDFs, path functions + selectors, clamp, helpers.
`).concat(qo({paths:n,minVisibilityThreshold:i,fullVisibilityThreshold:o}),`

void main() {
  int vIdx = int(a_vertexIndex);
  int pairIdx = vIdx / 2;
  int side = vIdx - pairIdx * 2; // 0 = left/bottom, 1 = right/top

  // --- Fetch edge data (2 texels per edge) ---
  int edgeIdx = int(a_edgeIndex);
  int texel0Idx = edgeIdx * 2;
  int texel1Idx = edgeIdx * 2 + 1;
  ivec2 e0 = ivec2(texel0Idx % u_edgeDataTextureWidth, texel0Idx / u_edgeDataTextureWidth);
  ivec2 e1 = ivec2(texel1Idx % u_edgeDataTextureWidth, texel1Idx / u_edgeDataTextureWidth);
  vec4 edgeData0 = texelFetch(u_edgeDataTexture, e0, 0);
  vec4 edgeData1 = texelFetch(u_edgeDataTexture, e1, 0);

  int srcIdx = int(edgeData0.x);
  int tgtIdx = int(edgeData0.y);
  float thickness = edgeData0.z;
  int pathId = int(edgeData1.z);

  // --- Fetch path attributes (curvature, etc.) ---
  {
    int edgeIdx = int(a_edgeAttrIndex);
`).concat(c.fetchCode,`
`).concat(c.varyingAssignments,`
  }

  // --- Fetch node data: geometry (texel 0) + rotation flags (texel 1) ---
  vec4 srcN = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx);
  vec4 tgtN = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx);

  vec2 source = srcN.xy;
  vec2 target = tgtN.xy;
  float sourceSize = srcN.z;
  float targetSize = tgtN.z;
  v_sourceNodeSize = sourceSize;
  v_targetNodeSize = targetSize;

  // --- Pixel-to-graph and label-size-to-graph conversions ---
  float matrixScaleX = length(vec2(u_matrix[0][0], u_matrix[1][0]));
  float pixelToGraph = 2.0 / (matrixScaleX * u_resolution.x);
  // Label sizes are in pixels, and scaled ones follow the zoom.
  float sizeToGraph = `).concat(l?"pixelToGraph * u_zoomSizeRatio":"pixelToGraph",`;

  float webGLThickness = thickness * u_correctionRatio / u_sizeRatio;

  // --- Body bounds (shared with edge label shader) ---
  vec4 edgeClamp = readFrameTexel(u_edgeFrameTexture, u_edgeFrameTextureWidth, edgeIdx);
  vec3 bodyBounds = computeEdgeLabelBodyBounds(
    edgeClamp.x, edgeClamp.y, edgeClamp.w,
    webGLThickness, HEAD_RATIO, TAIL_RATIO
  );
  float bodyStartDist = bodyBounds.x;
  float bodyEndDist = bodyBounds.y;
  float bodyLength = bodyBounds.z;

  // --- Text dimensions ---
  float baseFontSize = a_baseFontSize;
  float textWidthWebGL = a_totalTextWidth * baseFontSize / ATLAS_FONT_SIZE * sizeToGraph;
  float halfTextHeight = baseFontSize * 0.35 * sizeToGraph;
  float marginWebGL = a_margin * sizeToGraph;
  float paddingWebGL = a_padding * pixelToGraph;

  // --- Alpha modifier (shared with edge label shader) ---
  float alphaModifier = computeEdgeLabelAlpha(bodyLength, textWidthWebGL);
  if (alphaModifier <= 0.0 || textWidthWebGL <= 0.0) {
    gl_Position = vec4(2.0, 0.0, 0.0, 1.0);
    v_color = vec4(0.0);
    v_id = vec4(0.0);
    v_alphaModifier = 0.0;
    return;
  }

  // --- Perpendicular offset (shared with edge label shader) ---
  float bodyCenterDist = (bodyStartDist + bodyEndDist) * 0.5;
  float centerT = queryPathTAtDistance(pathId, bodyCenterDist, source, target);
  float screenDir = computeEdgeLabelScreenDir(pathId, centerT, source, target, u_matrix);
  float readingSign = `).concat(s?"screenDir":"1.0",`;
  float halfThickness = webGLThickness * 0.5;
  float perpOffset = computeEdgeLabelPerpOffset(
    a_positionMode, halfThickness, marginWebGL, halfTextHeight, readingSign, screenDir
  );

  // --- Ribbon span (clipped to body) ---
  float halfTextWebGL = textWidthWebGL * 0.5;
  float labelStartDist = max(bodyCenterDist - halfTextWebGL, bodyStartDist);
  float labelEndDist = min(bodyCenterDist + halfTextWebGL, bodyEndDist);

  // Sample centerline at this pair, then apply perpendicular offset.
  // The ribbon follows the centerline path (simple & robust); for curved edges
  // this closely matches the offset path the characters sit on.
  float u = float(pairIdx) / float(RIBBON_SEGMENTS);
  float arcDist = mix(labelStartDist, labelEndDist, u);
  float t = queryPathTAtDistance(pathId, arcDist, source, target);
  vec2 pos = queryPathPosition(pathId, t, source, target);
  vec2 tan = queryPathTangent(pathId, t, source, target);
  vec2 perp = vec2(-tan.y, tan.x);

  vec2 centerPos = pos + perp * perpOffset;

  float halfRibbon = halfTextHeight + paddingWebGL;
  float sideSign = side == 0 ? -1.0 : 1.0;
  vec2 ribbonPos = centerPos + perp * (sideSign * halfRibbon);

  vec3 clipPos = u_matrix * vec3(ribbonPos, 1.0);
  gl_Position = vec4(clipPos.xy, 0.0, 1.0);

  v_color = a_color;
  v_id = a_id;
  v_alphaModifier = alphaModifier;
}
`);return f}var fc=`#version 300 es
precision highp float;

in vec4 v_color;
in vec4 v_id;
in float v_alphaModifier;

out vec4 fragColor;

void main() {
#ifdef PICKING_MODE
  if (v_alphaModifier <= 0.0) discard;
  fragColor = v_id;
#else
  float alpha = v_color.a * v_alphaModifier;
  if (alpha <= 0.0) discard;
  fragColor = vec4(v_color.rgb * alpha, alpha);
#endif
}
`;function gc(a,n,t,e){var r=e.shaderConfig,i=r.paths,o=r.fontSizeMode;if(i.length===0)throw new Error("createEdgeLabelBackgroundProgram: shaderConfig must declare at least one path");var s=Pt(),l=nt([].concat(re(i),[s])),d=wa([].concat(re(i),[s]),l),u=hc(r),c=(function(f){function h(v,g,m){var p;return ye(this,h),p=Fe(this,h,[v,g,m]),E(p,"totalCount",0),E(p,"bufferCapacity",0),E(p,"edgeAttributeTexture",null),p.edgeAttributeTexture=new Ea(v,l),p.packedAttributeData=new Float32Array(l.floatsPerItem),p}return Ie(h,f),be(h,[{key:"getDefinition",value:function(){for(var g=WebGL2RenderingContext,m=g.FLOAT,p=g.UNSIGNED_BYTE,y=g.TRIANGLE_STRIP,x=[],S=0;S<wo;S++)x.push([S]);var _=["u_matrix","u_sizeRatio","u_correctionRatio","u_pixelRatio","u_cameraAngle","u_resolution","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_edgeDataTexture","u_edgeDataTextureWidth","u_edgeFrameTexture","u_edgeFrameTextureWidth"];return o==="scaled"&&_.push("u_zoomSizeRatio"),l.floatsPerItem>0&&_.push("u_edgeAttributeTexture","u_edgeAttributeTextureWidth","u_edgeAttributeTexelsPerEdge"),{VERTICES:wo,VERTEX_SHADER_SOURCE:u,FRAGMENT_SHADER_SOURCE:fc,METHOD:y,UNIFORMS:_,ATTRIBUTES:[{name:"a_edgeIndex",size:1,type:m},{name:"a_edgeAttrIndex",size:1,type:m},{name:"a_baseFontSize",size:1,type:m},{name:"a_totalTextWidth",size:1,type:m},{name:"a_positionMode",size:1,type:m},{name:"a_margin",size:1,type:m},{name:"a_padding",size:1,type:m},{name:"a_color",size:4,type:p,normalized:!0},{name:"a_id",size:4,type:p,normalized:!0}],CONSTANT_ATTRIBUTES:[{name:"a_vertexIndex",size:1,type:m}],CONSTANT_DATA:x}}},{key:"processEdgeLabelBackground",value:function(g,m,p){var y=0;if(this.edgeAttributeTexture&&l.floatsPerItem>0){y=this.edgeAttributeTexture.allocate(m);var x=this.packedAttributeData;Aa(d,p.edgeAttributes,x,"",cc,0),this.edgeAttributeTexture.updateAllAttributes(m,x)}var S=this.floats,_=this.ints,T=g*this.STRIDE;S[T++]=p.edgeIndex,S[T++]=y,S[T++]=p.baseFontSize,S[T++]=p.totalTextWidth,S[T++]=p.positionMode,S[T++]=p.margin,S[T++]=p.padding,S[T++]=p.color,_[T++]=p.id}},{key:"setUniforms",value:function(g,m){var p=m.gl,y=m.uniformLocations;if(p.uniformMatrix3fv(y.u_matrix,!1,g.matrix),p.uniform1f(y.u_sizeRatio,g.sizeRatio),p.uniform1f(y.u_correctionRatio,g.correctionRatio),p.uniform1f(y.u_pixelRatio,g.pixelRatio),p.uniform1f(y.u_cameraAngle,g.cameraAngle),p.uniform2f(y.u_resolution,g.width,g.height),y.u_nodeDataTexture!==void 0&&p.uniform1i(y.u_nodeDataTexture,g.nodeDataTextureUnit),y.u_nodeDataTextureWidth!==void 0&&p.uniform1i(y.u_nodeDataTextureWidth,g.nodeDataTextureWidth),y.u_minNodeSize!==void 0&&p.uniform1f(y.u_minNodeSize,g.minNodeSize*g.sizeRatio),y.u_edgeDataTexture!==void 0&&p.uniform1i(y.u_edgeDataTexture,g.edgeDataTextureUnit),y.u_edgeDataTextureWidth!==void 0&&p.uniform1i(y.u_edgeDataTextureWidth,g.edgeDataTextureWidth),y.u_edgeFrameTexture!==void 0&&p.uniform1i(y.u_edgeFrameTexture,g.edgeFrameTextureUnit),y.u_edgeFrameTextureWidth!==void 0&&p.uniform1i(y.u_edgeFrameTextureWidth,g.edgeFrameTextureWidth),o==="scaled"&&y.u_zoomSizeRatio!==void 0){var x=this.renderer.getSetting("zoomToSizeRatioFunction");p.uniform1f(y.u_zoomSizeRatio,1/x(g.zoomRatio))}this.edgeAttributeTexture&&l.floatsPerItem>0&&y.u_edgeAttributeTexture!==void 0&&(this.edgeAttributeTexture.bind(Tt),p.uniform1i(y.u_edgeAttributeTexture,Tt),p.uniform1i(y.u_edgeAttributeTextureWidth,this.edgeAttributeTexture.getTextureWidth()),p.uniform1i(y.u_edgeAttributeTexelsPerEdge,this.edgeAttributeTexture.getTexelsPerItem()))}},{key:"renderProgram",value:function(g,m){this.edgeAttributeTexture&&l.floatsPerItem>0&&this.edgeAttributeTexture.upload(),Be(h,"renderProgram",this,3)([g,m])}},{key:"kill",value:function(){this.edgeAttributeTexture&&(this.edgeAttributeTexture.kill(),this.edgeAttributeTexture=null),Be(h,"kill",this,3)([])}},{key:"drawWebGL",value:function(g,m){var p=m.gl;this.totalCount!==0&&p.drawArraysInstanced(p.TRIANGLE_STRIP,0,this.VERTICES,this.totalCount)}},{key:"reallocate",value:function(g){this.totalCount=g,g>this.bufferCapacity&&(this.bufferCapacity=Math.max(g,Math.ceil(this.bufferCapacity*1.5)||10),Be(h,"reallocate",this,3)([this.bufferCapacity]))}}])})(Gt);return new c(a,n,t)}function Xo(a){var n,t,e,r,i,o;return{paths:a.paths,headLengthRatio:(n=a.headLengthRatio)!==null&&n!==void 0?n:0,tailLengthRatio:(t=a.tailLengthRatio)!==null&&t!==void 0?t:0,fontSizeMode:(e=a.fontSizeMode)!==null&&e!==void 0?e:"fixed",minVisibilityThreshold:(r=a.minVisibilityThreshold)!==null&&r!==void 0?r:.7,fullVisibilityThreshold:(i=a.fullVisibilityThreshold)!==null&&i!==void 0?i:.8,keepUpright:(o=a.keepUpright)!==null&&o!==void 0?o:!0}}var pc=lt.fontSize,vc=17/64;function mc(a){var n=a.paths,t=a.hasBorder,e=t===void 0?!1:t,r=a.fontSizeMode,i=r===void 0?"fixed":r,o=a.minVisibilityThreshold,s=o===void 0?.5:o,l=a.fullVisibilityThreshold,d=l===void 0?.6:l,u=a.keepUpright,c=u===void 0?!0:u,f=i==="scaled",h=n.some(function(y){return y.hasSharpCorners}),v=Pt(),g=nt([].concat(re(n),[v])),m=Fn(g),p=`#version 300 es

// ============================================================================
// Attributes - Per Character (Instanced)
// ============================================================================

// Edge geometry: indices for texture lookup
// Edge data (source/target node indices, thickness, head/tail ratios) is fetched from edge data texture
// Edge path attributes (curvature, etc.) are fetched from edge attribute texture
in float a_edgeIndex;       // Index into edge data texture
in float a_edgeAttrIndex;   // Index into edge attribute texture (for curvature, etc.)
in float a_baseFontSize;    // Base font size in pixels (per-label)

// Character metrics (in glyph units = atlas font size pixels)
in vec4 a_charMetrics;      // (charTextOffset, charAdvance, totalTextWidth, positionMode)
in vec4 a_charDims;         // (charSize.x, charSize.y, charOffset.x, charOffset.y)

// Atlas texture coordinates
in vec4 a_texCoords;        // (x, y, width, height) in atlas pixels

// Label parameters
in vec2 a_labelParams;      // (margin, atlas layer)

// Appearance
in vec4 a_color;            // Character color (RGBA, normalized)
`.concat(e?"in vec4 a_borderColor;      // Border color (RGBA, normalized)":"",`

// ============================================================================
// Attributes - Per Vertex (Constant)
// ============================================================================

in vec2 a_quadCorner;       // Quad corner: (0,0), (1,0), (0,1), (1,1)

// ============================================================================
// Uniforms
// ============================================================================

uniform mat3 u_matrix;
uniform float u_sizeRatio;
uniform float u_correctionRatio;
uniform float u_pixelRatio;
uniform float u_cameraAngle;    // Required by node shape SDFs
// u_sdfBufferPixels kept for ABI compatibility but unused in shader
uniform float u_sdfBufferPixels;
uniform vec2 u_resolution;
uniform vec2 u_atlasSize;
uniform sampler2D u_nodeDataTexture; // Shared texture with node position/size/shape data
uniform int u_nodeDataTextureWidth;  // Width of 2D node data texture for coordinate calculation
uniform sampler2D u_edgeDataTexture; // Shared texture with edge data
uniform int u_edgeDataTextureWidth;  // Width of 2D edge data texture for coordinate calculation
uniform sampler2D u_edgeFrameTexture; // Per-edge clamp (tStart, tEnd, straightenFactor, pathLength)
uniform int u_edgeFrameTextureWidth;
`).concat(f?"uniform float u_zoomSizeRatio;  // Zoom-based size ratio from zoomToSizeRatioFunction":"",`

// Edge path attribute texture uniforms (for curvature and other path attributes)
`).concat(m.uniformDeclarations,`

// ============================================================================
// Varyings
// ============================================================================

out vec3 v_texCoord;
out vec4 v_color;
`).concat(e?"out vec4 v_borderColor;":"",`
out float v_edgeFade;  // 0 = fully visible, 1 = fully faded (outside body)
out float v_alphaModifier;  // 0-1 based on label visibility ratio
out float v_fontScale;  // Ratio of rendered font size to atlas font size
`).concat(e?"out float v_positionMode;  // Position mode for conditional border (0=over needs border)":"",`

// ============================================================================
// Constants
// ============================================================================

const float bias = 255.0 / 254.0;
const float FADE_WIDTH_PIXELS = 15.0;  // Width of fade gradient in pixels
const float ATLAS_FONT_SIZE = `).concat(Ge(pc),`;  // Base font size used in SDF atlas
const float VERTICAL_CENTER_RATIO = `).concat(Ge(vc),`;  // Baseline to visual center ratio

// ============================================================================
// Path Attribute Variables (set in main, used by path functions)
// ============================================================================
// Path attributes are fetched from the edge attribute texture and stored in
// variables with v_ prefix (e.g., v_curvature) for path functions to access.
`).concat(m.vertexVaryingDeclarations.replace(/out /g,""),`

// Node size variables (set in main, used by some path functions like loops).
// These mirror the v_sourceNodeSize / v_targetNodeSize varyings in generator.ts,
// but are plain floats here since the label shader is vertex-only.
float v_sourceNodeSize;
float v_targetNodeSize;

// Shared preamble: shape SDFs, path functions + selectors, clamp, helpers.
`).concat(qo({paths:n,minVisibilityThreshold:s,fullVisibilityThreshold:d}),`

// ============================================================================
// Main
// ============================================================================

void main() {
  // -------------------------------------------------------------------------
  // Fetch edge data from edge texture (2 texels per edge)
  // -------------------------------------------------------------------------
  // Texel 0: sourceNodeIndex, targetNodeIndex, thickness, reserved
  // Texel 1: headLengthRatio, tailLengthRatio, pathId, extremityIds
  int edgeIdx = int(a_edgeIndex);
  int texel0Idx = edgeIdx * 2;
  int texel1Idx = edgeIdx * 2 + 1;
  ivec2 edgeTexCoord0 = ivec2(texel0Idx % u_edgeDataTextureWidth, texel0Idx / u_edgeDataTextureWidth);
  ivec2 edgeTexCoord1 = ivec2(texel1Idx % u_edgeDataTextureWidth, texel1Idx / u_edgeDataTextureWidth);
  vec4 edgeData0 = texelFetch(u_edgeDataTexture, edgeTexCoord0, 0);
  vec4 edgeData1 = texelFetch(u_edgeDataTexture, edgeTexCoord1, 0);

  // Unpack edge data
  int srcIdx = int(edgeData0.x);
  int tgtIdx = int(edgeData0.y);
  float thickness = edgeData0.z;
  // edgeData0.w is reserved
  float headLengthRatio = edgeData1.x;
  float tailLengthRatio = edgeData1.y;
  int pathId = int(edgeData1.z);  // Path type for multi-path support
  float baseFontSize = a_baseFontSize;

  // -------------------------------------------------------------------------
  // Fetch path attributes from edge attribute texture
  // -------------------------------------------------------------------------
  // Note: The fetch code uses 'edgeIdx' variable, so we set it to the attribute texture index
  {
    int edgeIdx = int(a_edgeAttrIndex);  // Use attribute texture index for path attributes
`).concat(m.fetchCode,`
`).concat(m.varyingAssignments,`
  }

  // -------------------------------------------------------------------------
  // Fetch node data from node texture (geometry texel + rotation-flags texel)
  // -------------------------------------------------------------------------
  vec4 srcNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, srcIdx);
  vec4 tgtNodeData = readNodeData(u_nodeDataTexture, u_nodeDataTextureWidth, tgtIdx);

  vec2 source = srcNodeData.xy;
  vec2 target = tgtNodeData.xy;
  float sourceSize = srcNodeData.z;
  float targetSize = tgtNodeData.z;
  v_sourceNodeSize = sourceSize;
  v_targetNodeSize = targetSize;
  float charTextOffset = a_charMetrics.x;
  float charAdvance = a_charMetrics.y;
  float totalTextWidth = a_charMetrics.z;
  float positionMode = a_charMetrics.w;
  vec2 charSize = a_charDims.xy;
  vec2 charOffset = a_charDims.zw;
  float margin = a_labelParams.x;

  // -------------------------------------------------------------------------
  // Compute pixel-to-graph and label-size-to-graph conversions
  // -------------------------------------------------------------------------
  // This converts screen pixels to graph units such that N pixels on screen
  // becomes N pixels regardless of zoom level.
  // matrixScaleX is how much the matrix scales graph units to clip space
  float matrixScaleX = length(vec2(u_matrix[0][0], u_matrix[1][0]));
  float pixelToGraph = 2.0 / (matrixScaleX * u_resolution.x);
  // Label sizes are in pixels, and scaled ones follow the zoom.
  float zoomScale = `).concat(f?"u_zoomSizeRatio":"1.0",`;
  float sizeToGraph = pixelToGraph * zoomScale;

  // -------------------------------------------------------------------------
  // Step 1: Convert thickness to WebGL units
  // -------------------------------------------------------------------------
  float webGLThickness = thickness * u_correctionRatio / u_sizeRatio;

  // -------------------------------------------------------------------------
  // Step 2: Compute body bounds (truncated at node boundaries + extremities)
  // -------------------------------------------------------------------------
  vec4 edgeClamp = readFrameTexel(u_edgeFrameTexture, u_edgeFrameTextureWidth, edgeIdx);
  vec3 bodyBounds = computeEdgeLabelBodyBounds(
    edgeClamp.x, edgeClamp.y, edgeClamp.w,
    webGLThickness, headLengthRatio, tailLengthRatio
  );
  float bodyStartDist = bodyBounds.x;
  float bodyEndDist = bodyBounds.y;
  float bodyLength = bodyBounds.z;

  // -------------------------------------------------------------------------
  // Step 3: Compute font scale and text dimensions
  // -------------------------------------------------------------------------
  // fontScale is in screen pixels per atlas pixel
  float fontScale = baseFontSize / ATLAS_FONT_SIZE * zoomScale;
  float textWidthWebGL = totalTextWidth * fontScale * pixelToGraph;
  float charOffsetWebGL = charTextOffset * fontScale * pixelToGraph;
  float charAdvanceWebGL = charAdvance * fontScale * pixelToGraph;

  // Font scale varying for fragment shader gamma scaling.
  // Ratio of rendered font size to atlas font size — used to tighten the
  // anti-aliasing band for large labels so they stay sharp.
  v_fontScale = fontScale;

  // -------------------------------------------------------------------------
  // Step 4: Alpha modifier from how much of the label fits in the body
  // -------------------------------------------------------------------------
  float alphaModifier = computeEdgeLabelAlpha(bodyLength, textWidthWebGL);

  // -------------------------------------------------------------------------
  // Step 5: Compute character center offset (truncation check moved to after curvature adjustment)
  // -------------------------------------------------------------------------
  // Body center in arc distance
  float bodyCenterDist = (bodyStartDist + bodyEndDist) * 0.5;

  float centerT = queryPathTAtDistance(pathId, bodyCenterDist, source, target);
  float screenDir = computeEdgeLabelScreenDir(pathId, centerT, source, target, u_matrix);

  // Reversed labels lay their characters out from target to source
  float readingSign = `).concat(c?"screenDir":"1.0",`;

  // Character center position relative to label center (on centerline, before curvature adjustment)
  float charCenterOffset = readingSign * (charOffsetWebGL + charAdvanceWebGL * 0.5 - textWidthWebGL * 0.5);

  // -------------------------------------------------------------------------
  // Step 6: Compute perpendicular offset based on position mode
  // -------------------------------------------------------------------------
  // Position modes: 0=over, 1=above, 2=below, 3=auto
  // Needed early for curvature-adaptive character spacing in Step 7
  float halfThickness = webGLThickness * 0.5;
  float marginWebGL = margin * sizeToGraph;
  float halfTextHeight = baseFontSize * 0.35 * sizeToGraph;
  float perpOffset = computeEdgeLabelPerpOffset(
    positionMode, halfThickness, marginWebGL, halfTextHeight, readingSign, screenDir
  );

  // -------------------------------------------------------------------------
  // Step 7: Position character on path using offset path traversal
  // -------------------------------------------------------------------------
  // For "over" mode (perpOffset = 0), use simple centerline placement
  // For above/below modes, walk along the offset path to find correct position
  float charT;

  if (perpOffset == 0.0) {
    // Simple case: place on centerline
    float charArcDist = bodyCenterDist + charCenterOffset;
    charT = queryPathTAtDistance(pathId, charArcDist, source, target);
  } else {
    // Offset path traversal: walk along the offset curve to find character position
    // This ensures even character spacing regardless of curvature

    `).concat(h?`// -----------------------------------------------------------------------
    // Corner skip setup for step/taxi edges with above/below labels
    // -----------------------------------------------------------------------
    // At concave corners (inner side of the bend), characters would bunch up
    // because the offset path has near-zero arc length. We detect corner
    // crossings during the offset path traversal and add skip distance.

    // Get corner t values and concavity
    vec2 cornerTs = queryGetCornerTs(pathId, source, target);
    vec2 concavity = queryGetCornerConcavity(pathId, source, target, perpOffset);

    // Skip distance in graph units, proportional to on-screen font size
    float skipDistGraph = STEP_INNER_CORNER_SKIP_FACTOR * baseFontSize * sizeToGraph;

    // Corner t values for detecting crossings during traversal
    float corner1T = cornerTs.x;
    float corner2T = cornerTs.y;
    bool corner1IsConcave = concavity.x > 0.5;
    bool corner2IsConcave = concavity.y > 0.5;`:"",`

    // Target distance along offset path from center
    float targetOffsetDist = abs(charCenterOffset);

    // Handle center character (charCenterOffset ≈ 0) - no search needed
    if (targetOffsetDist < 0.0001) {
      charT = centerT;
    } else {
      vec2 centerPos = queryPathPosition(pathId, centerT, source, target);
      vec2 centerNormal = queryPathNormal(pathId, centerT, source, target);
      vec2 offsetCenter = centerPos + centerNormal * perpOffset;

      float searchDir = charCenterOffset > 0.0 ? 1.0 : -1.0;

      // Search bounds (t values for body start and end)
      float tBodyStart = queryPathTAtDistance(pathId, bodyStartDist, source, target);
      float tBodyEnd = queryPathTAtDistance(pathId, bodyEndDist, source, target);

      // Walk along offset path to find character position
      float accumDist = 0.0;
      vec2 prevOffsetPos = offsetCenter;
      float prevT = centerT;
      float foundT = centerT;

      // Search range depends on direction
      float tSearchEnd = searchDir > 0.0 ? tBodyEnd : tBodyStart;

      `).concat(h?`// Track which concave corners we've crossed to add skip distance
      bool crossedCorner1 = false;
      bool crossedCorner2 = false;
      float effectiveTargetDist = targetOffsetDist;`:"",`

      const int STEPS = 32;
      for (int i = 1; i <= STEPS; i++) {
        // Step along centerline t, from center toward target
        float stepT = centerT + searchDir * float(i) * abs(tSearchEnd - centerT) / float(STEPS);

        `).concat(h?`// Check for concave corner crossings and add skip distance
        // Corner 1 crossing check
        if (corner1IsConcave && !crossedCorner1) {
          bool crossingCorner1 = (searchDir > 0.0)
            ? (prevT < corner1T && stepT >= corner1T)
            : (prevT > corner1T && stepT <= corner1T);
          if (crossingCorner1) {
            crossedCorner1 = true;
            effectiveTargetDist += skipDistGraph;
          }
        }

        // Corner 2 crossing check
        if (corner2IsConcave && !crossedCorner2) {
          bool crossingCorner2 = (searchDir > 0.0)
            ? (prevT < corner2T && stepT >= corner2T)
            : (prevT > corner2T && stepT <= corner2T);
          if (crossingCorner2) {
            crossedCorner2 = true;
            effectiveTargetDist += skipDistGraph;
          }
        }`:"",`

        // Compute offset position at this t
        vec2 stepPos = queryPathPosition(pathId, stepT, source, target);
        vec2 stepNormal = queryPathNormal(pathId, stepT, source, target);
        vec2 offsetPos = stepPos + stepNormal * perpOffset;

        // Distance along offset path
        float segDist = length(offsetPos - prevOffsetPos);

        `).concat(h?`if (accumDist + segDist >= effectiveTargetDist) {
          // Interpolate within segment to find exact t
          float remaining = effectiveTargetDist - accumDist;
          float segT = remaining / max(segDist, 0.0001);
          foundT = mix(prevT, stepT, segT);
          break;
        }`:`if (accumDist + segDist >= targetOffsetDist) {
          // Interpolate within segment to find exact t
          float remaining = targetOffsetDist - accumDist;
          float segT = remaining / max(segDist, 0.0001);
          foundT = mix(prevT, stepT, segT);
          break;
        }`,`

        accumDist += segDist;
        prevOffsetPos = offsetPos;
        prevT = stepT;
        // Update foundT to last valid position in case loop exhausts without finding target
        foundT = stepT;
      }

      charT = foundT;
    }
  }

  // Get position and tangent at final character position
  vec2 pathPos = queryPathPosition(pathId, charT, source, target);
  vec2 tangent = queryPathTangent(pathId, charT, source, target);

  // Compute perpendicular direction (90 degrees from tangent)
  vec2 perpDir = vec2(-tangent.y, tangent.x);

  // Apply perpendicular offset to path position
  vec2 offsetPathPos = pathPos + perpDir * perpOffset;

  // -------------------------------------------------------------------------
  // Step 8: Build character quad
  // -------------------------------------------------------------------------
  // Character size in screen pixels
  vec2 charSizePixels = charSize * fontScale;

  // Character offset from origin to the atlas region's top-left corner.
  // bearingX/bearingY already include the SDF buffer.
  vec2 charOffsetPixels = charOffset * fontScale;

  // The character's local X offset from pathPos (which is at character center)
  float charLocalX = -charAdvance * 0.5 * fontScale;

  // Build quad position:
  // - Start at character origin (charLocalX on X axis, 0 on Y axis = baseline)
  // - Add bearing offset to get to atlas region corner
  // - Add quad corner * size to get vertex position
  vec2 quadPos;
  quadPos.x = charLocalX + charOffsetPixels.x + a_quadCorner.x * charSizePixels.x;
  // charOffset.y = -bearingY (negated), so -charOffsetPixels.y = bearingY * fontScale
  // (distance from baseline to atlas region top, positive = upward)
  // Quad corner (0,0) = bottom-left, (1,1) = top-right
  quadPos.y = -charOffsetPixels.y - charSizePixels.y * (1.0 - a_quadCorner.y);

  // Center vertically on the path by offsetting by half the visual text height
  // VERTICAL_CENTER_RATIO is the distance from baseline to visual center as a ratio of atlas font size
  float verticalCenterOffset = VERTICAL_CENTER_RATIO * ATLAS_FONT_SIZE * fontScale;
  quadPos.y -= verticalCenterOffset;

  // -------------------------------------------------------------------------
  // Step 9: Rotate quad to align with tangent
  // -------------------------------------------------------------------------
  // Rotation matrix from the reading direction
  // readingDir = (cos(angle), sin(angle)), so we can build rotation directly
  vec2 readingDir = tangent * readingSign;
  mat2 rotation = mat2(readingDir.x, readingDir.y, -readingDir.y, readingDir.x);

  // Convert pixel offset to WebGL units for rotation
  vec2 quadPosWebGL = quadPos * pixelToGraph;

  // Rotate around character center on path
  vec2 rotatedOffset = rotation * quadPosWebGL;

  // Final position in graph space (using offset path position for above/below modes)
  vec2 worldPos = offsetPathPos + rotatedOffset;

  // -------------------------------------------------------------------------
  // Step 10: Transform to clip space
  // -------------------------------------------------------------------------
  vec3 clipPos = u_matrix * vec3(worldPos, 1.0);
  gl_Position = vec4(clipPos.xy, 0.0, 1.0);

  // -------------------------------------------------------------------------
  // Step 11: Texture coordinates
  // -------------------------------------------------------------------------
  // Flip Y for texture coordinates (texture Y goes down, quad Y goes up)
  vec2 texCorner = vec2(a_quadCorner.x, 1.0 - a_quadCorner.y);
  v_texCoord = vec3((a_texCoords.xy + texCorner * a_texCoords.zw) / u_atlasSize, a_labelParams.y);

  // -------------------------------------------------------------------------
  // Step 12: Pass color, border color, and alpha modifier
  // -------------------------------------------------------------------------
  v_color = a_color;
  v_color.a *= bias;
`).concat(e?`  v_borderColor = a_borderColor;
  v_borderColor.a *= bias;
  v_positionMode = positionMode;`:"",`
  v_alphaModifier = alphaModifier;

  // -------------------------------------------------------------------------
  // Step 13: Compute edge fade for soft truncation
  // -------------------------------------------------------------------------
  // Convert fade width from pixels to WebGL units
  float fadeWidthWebGL = FADE_WIDTH_PIXELS * pixelToGraph;

  // Compute the arc position of THIS VERTEX (not just character center)
  // The quad extends from charCenter - advance/2 to charCenter + advance/2
  // a_quadCorner.x is 0 for left edge, 1 for right edge
  float vertexLocalOffset = readingSign * (a_quadCorner.x - 0.5) * charAdvanceWebGL;
  float vertexArcOffset = charCenterOffset + vertexLocalOffset;

  // Compute distance from body edges (positive = inside body, negative = outside)
  float halfBody = bodyLength * 0.5;
  float distFromStart = vertexArcOffset + halfBody;  // Distance from body start edge
  float distFromEnd = halfBody - vertexArcOffset;    // Distance from body end edge
  float distFromEdge = min(distFromStart, distFromEnd);

  // Compute fade: 0 = fully visible (deep inside body), 1 = fully faded (at body edge)
  // Fade goes from 0 (at 2*fadeWidth inside) to 1 (at body edge)
  // This ensures text is fully transparent before reaching extremities
  v_edgeFade = 1.0 - smoothstep(0.0, fadeWidthWebGL * 2.0, distFromEdge);
}
`);return p}function yc(){var a=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{},n=a.hasBorder,t=n===void 0?!1:n,e=`#version 300 es
precision highp float;

in vec3 v_texCoord;
in vec4 v_color;
`.concat(t?"in vec4 v_borderColor;":"",`
in float v_edgeFade;  // 0 = fully visible, 1 = fully faded
in float v_alphaModifier;  // 0-1 based on label visibility ratio
in float v_fontScale;  // Ratio of rendered font size to atlas font size
`).concat(t?"in float v_positionMode;  // Position mode (0=over, 1=above, 2=below, 3=auto)":"",`

uniform mediump sampler2DArray u_atlas;
uniform float u_gamma;
uniform float u_sdfBuffer;
uniform float u_pixelRatio;
`).concat(t?"uniform float u_borderWidth;  // Border width in SDF units (normalized)":"",`

// Fragment output (single target - picking handled via separate pass)
out vec4 fragColor;

void main() {
  #ifdef PICKING_MODE
    // Edge labels are not pickable - discard all fragments in picking mode
    fragColor = vec4(0.0);
    discard;
  #else
  // SDF stores normalized distance: 0.5 = on edge, >0.5 = inside glyph
  float sdfValue = texture(u_atlas, v_texCoord).a;

  // Edge threshold accounting for SDF buffer padding
  float edge = 1.0 - u_sdfBuffer;

  // Scale gamma inversely with font scale so small labels get a wider AA band
  // (smoother) and large labels get a tighter band (sharper).
  float aaWidth = u_gamma / (u_pixelRatio * v_fontScale);

  // Apply edge fade for soft truncation at body boundaries
  // Also apply visibility-based alpha modifier for short edge labels
  float edgeAlpha = (1.0 - v_edgeFade) * v_alphaModifier;

`).concat(t?`  // Fill alpha: fully opaque inside the glyph
  float fillAlpha = smoothstep(edge - aaWidth, edge + aaWidth, sdfValue);

  // Only apply border for "over" position mode (v_positionMode == 0.0)
  // Labels positioned above/below/auto don't overlap the edge line and don't need borders
  if (v_positionMode < 0.5) {
    // Border rendering: compute alpha for both fill and border regions
    // Border extends from (edge - borderWidth) to edge
    float borderEdge = edge - u_borderWidth;

    // Border alpha: opaque in the border region (between borderEdge and edge)
    float borderAlpha = smoothstep(borderEdge - aaWidth, borderEdge + aaWidth, sdfValue);

    // Composite: fill on top of border
    // Border is visible where borderAlpha > 0 but fillAlpha < 1
    vec3 borderColorPremult = v_borderColor.rgb * v_borderColor.a * borderAlpha * edgeAlpha;
    vec3 fillColorPremult = v_color.rgb * v_color.a * fillAlpha * edgeAlpha;

    // Blend fill over border (fill replaces border where fill is opaque)
    float finalBorderAlpha = borderAlpha * (1.0 - fillAlpha);
    vec3 finalColor = fillColorPremult + v_borderColor.rgb * v_borderColor.a * finalBorderAlpha * edgeAlpha;
    float finalAlpha = (v_color.a * fillAlpha + v_borderColor.a * finalBorderAlpha) * edgeAlpha;

    fragColor = vec4(finalColor, finalAlpha);
  } else {
    // No border for above/below/auto positions - simple text rendering
    float finalAlpha = v_color.a * fillAlpha * edgeAlpha;
    fragColor = vec4(v_color.rgb * finalAlpha, finalAlpha);
  }`:`  // Smooth transition from transparent to opaque at glyph edge
  float alpha = smoothstep(edge - aaWidth, edge + aaWidth, sdfValue);

  // Premultiplied alpha output
  float finalAlpha = v_color.a * alpha * edgeAlpha;
  fragColor = vec4(v_color.rgb * finalAlpha, finalAlpha);`,`
  #endif
}
`);return e}function bc(a){var n=arguments.length>1&&arguments[1]!==void 0?arguments[1]:!1,t=arguments.length>2&&arguments[2]!==void 0?arguments[2]:"fixed",e=["u_matrix","u_sizeRatio","u_correctionRatio","u_pixelRatio","u_cameraAngle","u_sdfBufferPixels","u_resolution","u_atlasSize","u_atlas","u_gamma","u_sdfBuffer","u_nodeDataTexture","u_nodeDataTextureWidth","u_minNodeSize","u_edgeDataTexture","u_edgeDataTextureWidth","u_edgeFrameTexture","u_edgeFrameTextureWidth","u_edgeAttributeTexture","u_edgeAttributeTextureWidth","u_edgeAttributeTexelsPerEdge"];t==="scaled"&&e.push("u_zoomSizeRatio"),n&&e.push("u_borderWidth");var r=V(a),i;try{for(r.s();!(i=r.n()).done;){var o=i.value,s=V(o.uniforms),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;e.includes(d.name)||e.push(d.name)}}catch(u){s.e(u)}finally{s.f()}}}catch(u){r.e(u)}finally{r.f()}return e}function xc(a){var n=a.hasBorder,t=n===void 0?!1:n,e=a.fontSizeMode,r=e===void 0?"fixed":e;return{vertexShader:mc(a),fragmentShader:yc({hasBorder:t}),uniforms:bc(a.paths,t,r)}}var _c=new Map;function Tc(a){switch(a){case"over":return 0;case"above":return 1;case"below":return 2;case"auto":return 3;default:return 0}}function Sc(a,n,t,e){var r=e.color,i=e.margin,o=e.textBorder,s=Xo(e),l=s.paths,d=s.fontSizeMode,u=s.minVisibilityThreshold,c=s.fullVisibilityThreshold,f=s.keepUpright,h=!!o,v=xc({paths:l,hasBorder:h,fontSizeMode:d,minVisibilityThreshold:u,fullVisibilityThreshold:c,keepUpright:f}),g=(function(m){function p(y,x,S){var _;ye(this,p),_=Fe(this,p,[y,x,S]),E(_,"atlasTexture",null),E(_,"atlasNeedsUpdate",!1),E(_,"refreshTimeout",null),E(_,"labelGlyphCache",new Map),E(_,"edgeAttributeTexture",null);var T=Pt();if(_.attributeLayout=nt([].concat(re(l),[T])),_.attrDescriptors=wa([].concat(re(l),[T]),_.attributeLayout),_.edgeAttributeTexture=new Ea(y,_.attributeLayout),_.packedAttributeData=new Float32Array(_.attributeLayout.floatsPerItem),_.atlasManager=new Nt,_.gamma=.025,_.sdfBuffer=lt.cutoff,_.atlasTexture=zo(y),!_.atlasTexture)throw new Error("EdgeLabelProgram: failed to create atlas texture");_.atlasManager.on(Nt.ATLAS_UPDATED_EVENT,function(){_.atlasNeedsUpdate=!0,_.refreshTimeout!==null&&clearTimeout(_.refreshTimeout),_.refreshTimeout=setTimeout(function(){_.refreshTimeout=null,_.renderer.refresh()},0)});var C={family:"sans-serif",weight:"normal",style:"normal"};return _.defaultFontKey=_.atlasManager.registerFont(C),_}return Ie(p,m),be(p,[{key:"getDefinition",value:function(){var x=WebGL2RenderingContext,S=x.FLOAT,_=x.UNSIGNED_BYTE,T=x.TRIANGLE_STRIP,C=new Set,D=[],P=V(l),k;try{for(P.s();!(k=P.n()).done;){var I=k.value,L=V(I.attributes),G;try{for(L.s();!(G=L.n()).done;){var A=G.value,R=A.name.startsWith("a_")?A.name:"a_".concat(A.name);C.has(R)||(C.add(R),D.push({name:R,size:A.size,type:A.type}))}}catch(z){L.e(z)}finally{L.f()}}}catch(z){P.e(z)}finally{P.f()}return{VERTICES:4,VERTEX_SHADER_SOURCE:v.vertexShader,FRAGMENT_SHADER_SOURCE:v.fragmentShader,METHOD:T,UNIFORMS:v.uniforms,ATTRIBUTES:[{name:"a_edgeIndex",size:1,type:S},{name:"a_edgeAttrIndex",size:1,type:S},{name:"a_baseFontSize",size:1,type:S},{name:"a_charMetrics",size:4,type:S},{name:"a_charDims",size:4,type:S},{name:"a_texCoords",size:4,type:S},{name:"a_labelParams",size:2,type:S},{name:"a_color",size:4,type:_,normalized:!0}].concat(re(h?[{name:"a_borderColor",size:4,type:_,normalized:!0}]:[]),re(D.filter(function(z){return!["a_curvature","curvature"].includes(z.name)}))),CONSTANT_ATTRIBUTES:[{name:"a_quadCorner",size:2,type:S}],CONSTANT_DATA:[[0,0],[1,0],[0,1],[1,1]]}}},{key:"prepareLabelGlyphs",value:function(x,S){if(S.hidden||!S.text){this.labelGlyphCache.delete(x);return}var _=S.text,T=S.fontKey||this.defaultFontKey;this.atlasManager.ensureGlyphs(_,T);var C=[],D=[],P=0,k=V(_),I;try{for(k.s();!(I=k.n()).done;){var L=I.value,G=L.codePointAt(0);if(G===void 0){C.push(void 0),D.push(P);continue}var A=this.atlasManager.getGlyph(G,T);C.push(A),D.push(P),A&&(P+=A.advance)}}catch(R){k.e(R)}finally{k.f()}this.labelGlyphCache.set(x,{glyphs:C,xOffsets:D,totalWidth:P})}},{key:"processCharacter",value:function(x,S,_,T){var C,D,P,k=this.floats,I=this.STRIDE,L=x*I,G=this.labelGlyphCache.get(S.parentKey);if(!G||!G.glyphs[T]){for(var A=0;A<I;A++)k[L+A]=0;return}var R=G.glyphs[T],z=G.xOffsets[T],B=p.labelColor,M=B&&_e(B)==="object"&&"color"in B&&B.color?B.color:S.color,W=et(M),H=L;k[H++]=S.edgeIndex,k[H++]=(C=(D=this.edgeAttributeTexture)===null||D===void 0?void 0:D.getIndex(S.parentKey))!==null&&C!==void 0?C:0,k[H++]=S.size,k[H++]=z,k[H++]=R.advance,k[H++]=G.totalWidth,k[H++]=Tc(S.position),k[H++]=R.atlasWidth,k[H++]=R.atlasHeight,k[H++]=R.bearingX,k[H++]=-R.bearingY,k[H++]=R.atlasX,k[H++]=R.atlasY,k[H++]=R.atlasWidth,k[H++]=R.atlasHeight;var Y=(P=p.labelMargin)!==null&&P!==void 0?P:S.margin;if(k[H++]=Y,k[H++]=R.atlasIndex,k[H++]=W,h&&o){var ee;typeof o.color=="string"?ee=o.color:ee=o.color.color||"#ffffff",k[H++]=et(ee)}var he=new Set,J=V(l),ue;try{for(J.s();!(ue=J.n()).done;){var Re=ue.value,le=V(Re.attributes),Ne;try{for(le.s();!(Ne=le.n()).done;){var b=Ne.value,We=b.name.startsWith("a_")?b.name.slice(2):b.name;if(We!=="curvature"&&!he.has(We)){he.add(We);for(var Oe=0;Oe<b.size;Oe++)k[H++]=0}}}catch(N){le.e(N)}finally{le.f()}}}catch(N){J.e(N)}finally{J.f()}}},{key:"processEdgeLabel",value:function(x,S,_){if(this.prepareLabelGlyphs(x,_),this.edgeAttributeTexture&&!_.hidden&&_.text){this.edgeAttributeTexture.allocate(x);var T=this.packedAttributeData;Aa(this.attrDescriptors,_.edgeAttributes,T,"",_c,0),this.edgeAttributeTexture.updateAllAttributes(x,T)}return Be(p,"processLabel",this,3)([x,S,_])}},{key:"updateAtlasTexture",value:function(){if(this.atlasNeedsUpdate){var x=this.atlasManager.getTextures();x.length===0||!this.atlasTexture||(Bo(this.normalProgram.gl,this.atlasTexture,x),this.atlasNeedsUpdate=!1)}}},{key:"setUniforms",value:function(x,S){var _=S.gl,T=S.uniformLocations,C=_r(this.atlasManager.getTextures());if(_.uniformMatrix3fv(T.u_matrix,!1,x.matrix),_.uniform1f(T.u_sizeRatio,x.sizeRatio),_.uniform1f(T.u_correctionRatio,x.correctionRatio),_.uniform1f(T.u_pixelRatio,x.pixelRatio),_.uniform1f(T.u_cameraAngle,x.cameraAngle),_.uniform1f(T.u_sdfBufferPixels,lt.buffer),_.uniform2f(T.u_resolution,x.width,x.height),_.uniform2f(T.u_atlasSize,C[0],C[1]),_.uniform1f(T.u_gamma,this.gamma),_.uniform1f(T.u_sdfBuffer,this.sdfBuffer),_.activeTexture(_.TEXTURE0),_.bindTexture(_.TEXTURE_2D_ARRAY,this.atlasTexture),_.uniform1i(T.u_atlas,0),T.u_nodeDataTexture!==void 0&&_.uniform1i(T.u_nodeDataTexture,x.nodeDataTextureUnit),T.u_nodeDataTextureWidth!==void 0&&_.uniform1i(T.u_nodeDataTextureWidth,x.nodeDataTextureWidth),T.u_minNodeSize!==void 0&&_.uniform1f(T.u_minNodeSize,x.minNodeSize*x.sizeRatio),T.u_edgeDataTexture!==void 0&&_.uniform1i(T.u_edgeDataTexture,x.edgeDataTextureUnit),T.u_edgeDataTextureWidth!==void 0&&_.uniform1i(T.u_edgeDataTextureWidth,x.edgeDataTextureWidth),T.u_edgeFrameTexture!==void 0&&_.uniform1i(T.u_edgeFrameTexture,x.edgeFrameTextureUnit),T.u_edgeFrameTextureWidth!==void 0&&_.uniform1i(T.u_edgeFrameTextureWidth,x.edgeFrameTextureWidth),h&&o&&T.u_borderWidth!==void 0){var D=o.width/lt.buffer*this.sdfBuffer;_.uniform1f(T.u_borderWidth,D)}if(this.edgeAttributeTexture&&T.u_edgeAttributeTexture!==void 0&&(this.edgeAttributeTexture.bind(Tt),_.uniform1i(T.u_edgeAttributeTexture,Tt),_.uniform1i(T.u_edgeAttributeTextureWidth,this.edgeAttributeTexture.getTextureWidth()),_.uniform1i(T.u_edgeAttributeTexelsPerEdge,this.edgeAttributeTexture.getTexelsPerItem())),d==="scaled"&&T.u_zoomSizeRatio!==void 0){var P=this.renderer.getSetting("zoomToSizeRatioFunction"),k=1/P(x.zoomRatio);_.uniform1f(T.u_zoomSizeRatio,k)}}},{key:"renderProgram",value:function(x,S){this.updateAtlasTexture(),this.atlasManager.hasPendingGlyphs()&&(this.atlasManager.flush(),this.updateAtlasTexture()),this.edgeAttributeTexture&&this.edgeAttributeTexture.upload(),Be(p,"renderProgram",this,3)([x,S])}},{key:"registerFont",value:function(x){var S=arguments.length>1&&arguments[1]!==void 0?arguments[1]:"normal",_=arguments.length>2&&arguments[2]!==void 0?arguments[2]:"normal";return this.atlasManager.registerFont({family:x,weight:S,style:_})}},{key:"getAtlasManager",value:function(){return this.atlasManager}},{key:"ensureGlyphsReady",value:function(x,S){var _=S||this.defaultFontKey,T=V(x),C;try{for(T.s();!(C=T.n()).done;){var D=C.value;this.atlasManager.ensureGlyphs(D,_)}}catch(P){T.e(P)}finally{T.f()}this.atlasManager.flush()}},{key:"measureLabelAtlasWidth",value:function(x,S){var _=S||this.defaultFontKey;this.atlasManager.ensureGlyphs(x,_),this.atlasManager.hasPendingGlyphs()&&this.atlasManager.flush();var T=0,C=V(x),D;try{for(C.s();!(D=C.n()).done;){var P=D.value,k=P.codePointAt(0);if(k!==void 0){var I=this.atlasManager.getGlyph(k,_);I&&(T+=I.advance)}}}catch(L){C.e(L)}finally{C.f()}return T}},{key:"measureLabel",value:function(x,S,_){var T=this.measureLabelAtlasWidth(x,_),C=S/lt.fontSize;return{width:T*C,height:S,textHeight:S}}},{key:"kill",value:function(){var x=this.normalProgram.gl;this.refreshTimeout!==null&&(clearTimeout(this.refreshTimeout),this.refreshTimeout=null),this.atlasTexture&&(x.deleteTexture(this.atlasTexture),this.atlasTexture=null),this.edgeAttributeTexture&&(this.edgeAttributeTexture.kill(),this.edgeAttributeTexture=null),this.atlasManager.destroy(),this.labelGlyphCache.clear(),Be(p,"kill",this,3)([])}}])})(Go);return E(g,"labelColor",r),E(g,"labelMargin",i),new g(a,n,t)}function Ec(){var a=`
// No extremity - always returns positive (outside)
float extremity_none(vec2 uv, float lengthRatio, float widthRatio) {
  return 1.0;
}
`;return{name:"none",glsl:a,length:0,widthFactor:1,margin:0,uniforms:[],attributes:[]}}function Yo(a,n,t,e,r,i,o){var s,l,d=$o(e),u=d.paths,c=d.layers,f=d.defaultHead,h=d.defaultTail,v=[Ec()].concat(re(d.extremities)),g={},m={};u.forEach(function(L,G){return g[L.name]=G}),v.forEach(function(L,G){return m[L.name]=G});var p=(s=m[f])!==null&&s!==void 0?s:0,y=(l=m[h])!==null&&l!==void 0?l:0,x=null,S=nt([].concat(re(u),re(c))),_=(function(L){function G(A,R,z){var B;ye(this,G),x||(x=Eo({paths:u,extremities:v,layers:c,antialias:r})),B=Fe(this,G,[A,R,z]),E(B,"layerLifecycles",new Map),E(B,"needsShaderRegeneration",!1),E(B,"edgeAttributeTexture",null),E(B,"layout",S),E(B,"attrDescriptors",[]),E(B,"lifecycleIndexOffset",u.length),B._pickingBuffer=R,B.edgeAttributeTexture=new Ea(A,B.layout),B.packedAttributeData=new Float32Array(B.layout.floatsPerItem),c.forEach(function(W,H){if(W.lifecycle){var Y={gl:A,renderer:{refresh:function(){return z.refresh()}},getUniformLocation:function(he){return A.getUniformLocation(B.normalProgram.program,he)},requestShaderRegeneration:function(){B.needsShaderRegeneration=!0},requestRefresh:function(){z.refresh()}};B.layerLifecycles.set(H,W.lifecycle(Y))}}),B.layerLifecycles.forEach(function(W){var H;return(H=W.init)===null||H===void 0?void 0:H.call(W)});var M=new Map;return B.layerLifecycles.forEach(function(W,H){W.getAttributeData&&M.set(u.length+H,W)}),B.attrDescriptors=wa([].concat(re(u),re(c)),B.layout,M),B}return Ie(G,L),be(G,[{key:"getAttributeTexture",value:function(){return this.edgeAttributeTexture}},{key:"resolveEdgeIds",value:function(R,z,B){var M=R,W=0,H=p,Y=y,ee=z?M.selfLoopPath:B&&M.parallelPath?M.parallelPath:M.path;ee&&g[ee]!==void 0&&(W=g[ee]),M.head&&M.head!=="none"&&m[M.head]!==void 0&&(H=m[M.head]),M.tail&&M.tail!=="none"&&m[M.tail]!==void 0&&(Y=m[M.tail]);var he=v[H],J=v[Y];return{pathId:W,headId:H,tailId:Y,headLengthRatio:gt(he.length)?0:he.length,tailLengthRatio:gt(J.length)?0:J.length}}},{key:"getDefinition",value:function(){var R=WebGL2RenderingContext,z=R.TRIANGLE_STRIP,B=z,M=x;return{VERTICES:M.verticesPerEdge,VERTEX_SHADER_SOURCE:M.vertexShader,FRAGMENT_SHADER_SOURCE:M.fragmentShader,METHOD:B,UNIFORMS:M.uniforms,ATTRIBUTES:M.attributes,CONSTANT_ATTRIBUTES:M.constantAttributes,CONSTANT_DATA:M.constantData}}},{key:"maybeRegenerateShaders",value:function(){var R=this;if(this.needsShaderRegeneration){this.needsShaderRegeneration=!1;var z=c.map(function(he,J){var ue=R.layerLifecycles.get(J);return ue!=null&&ue.regenerate?ue.regenerate():he});x=Eo({paths:u,extremities:v,layers:z,antialias:this.renderer.getSetting("antialiasEdges")});var B=this.normalProgram.gl,M=this.normalProgram,W=M.program,H=M.buffer,Y=M.vertexShader,ee=M.fragmentShader;B.deleteProgram(W),B.deleteBuffer(H),B.deleteShader(Y),B.deleteShader(ee),this.normalProgram=this.getProgramInfo("normal",B,x.vertexShader,x.fragmentShader,this._pickingBuffer)}}},{key:"process",value:function(R,z,B,M,W,H){var Y=z*this.STRIDE;if(W.visibility==="hidden"||B.visibility==="hidden"||M.visibility==="hidden"){for(var ee=Y+this.STRIDE;Y<ee;Y++)this.floats[Y]=0;this.floats[z*this.STRIDE]=Io;return}this.processVisibleItem(Zt(R),Y,B,M,W,H)}},{key:"processVisibleItem",value:function(R,z,B,M,W,H){var Y,ee=this.floats,he=this.ints;ee[z++]=H,ee[z++]=et(W.color),he[z++]=R,ee[z++]=(Y=W.opacity)!==null&&Y!==void 0?Y:1;var J=this.packedAttributeData;Aa(this.attrDescriptors,W,J,W.color,this.layerLifecycles,this.lifecycleIndexOffset),this.edgeAttributeTexture.updateAllAttributesAtRow(H,J)}},{key:"setUniforms",value:function(R,z){var B=this,M=z.gl,W=z.uniformLocations;W.u_matrix&&M.uniformMatrix3fv(W.u_matrix,!1,R.matrix),W.u_sizeRatio&&M.uniform1f(W.u_sizeRatio,R.sizeRatio),W.u_correctionRatio&&M.uniform1f(W.u_correctionRatio,R.correctionRatio),W.u_zoomRatio&&M.uniform1f(W.u_zoomRatio,R.zoomRatio),W.u_pixelRatio&&M.uniform1f(W.u_pixelRatio,R.pixelRatio),W.u_cameraAngle&&M.uniform1f(W.u_cameraAngle,R.cameraAngle),W.u_feather&&M.uniform1f(W.u_feather,R.antiAliasingFeather),W.u_minEdgeThickness&&M.uniform1f(W.u_minEdgeThickness,R.minEdgeThickness),W.u_pickingPadding&&M.uniform1f(W.u_pickingPadding,R.edgePickingPadding),W.u_nodeDataTexture&&M.uniform1i(W.u_nodeDataTexture,R.nodeDataTextureUnit),W.u_nodeDataTextureWidth&&M.uniform1i(W.u_nodeDataTextureWidth,R.nodeDataTextureWidth),W.u_minNodeSize&&M.uniform1f(W.u_minNodeSize,R.minNodeSize*R.sizeRatio),W.u_edgeDataTexture&&M.uniform1i(W.u_edgeDataTexture,R.edgeDataTextureUnit),W.u_edgeDataTextureWidth&&M.uniform1i(W.u_edgeDataTextureWidth,R.edgeDataTextureWidth),W.u_edgeFrameTexture&&M.uniform1i(W.u_edgeFrameTexture,R.edgeFrameTextureUnit),W.u_edgeFrameTextureWidth&&M.uniform1i(W.u_edgeFrameTextureWidth,R.edgeFrameTextureWidth),this.edgeAttributeTexture&&this.layout.floatsPerItem>0&&(this.edgeAttributeTexture.bind(Tt),W.u_edgeAttributeTexture&&M.uniform1i(W.u_edgeAttributeTexture,Tt),W.u_edgeAttributeTextureWidth&&M.uniform1i(W.u_edgeAttributeTextureWidth,this.edgeAttributeTexture.getTextureWidth()),W.u_edgeAttributeTexelsPerEdge&&M.uniform1i(W.u_edgeAttributeTexelsPerEdge,this.edgeAttributeTexture.getTexelsPerItem()));var H=new Set;u.forEach(function(Y){Y.uniforms.forEach(function(ee){H.has(ee.name)||(H.add(ee.name),B.setTypedUniform(ee,z))})}),v.forEach(function(Y){Y.uniforms.forEach(function(ee){H.has(ee.name)||(H.add(ee.name),B.setTypedUniform(ee,z))})}),c.forEach(function(Y){Y.uniforms.forEach(function(ee){H.has(ee.name)||(H.add(ee.name),B.setTypedUniform(ee,z))})})}},{key:"render",value:function(R,z,B){this.maybeRegenerateShaders(),Be(G,"render",this,3)([R,z,B])}},{key:"renderProgram",value:function(R,z){this.layerLifecycles.forEach(function(B){var M;return(M=B.beforeRender)===null||M===void 0?void 0:M.call(B)}),Be(G,"renderProgram",this,3)([R,z])}},{key:"uploadAttributeTexture",value:function(){this.edgeAttributeTexture&&this.layout.floatsPerItem>0&&this.edgeAttributeTexture.upload()}},{key:"kill",value:function(){this.layerLifecycles.forEach(function(R){var z;return(z=R.kill)===null||z===void 0?void 0:z.call(R)}),this.edgeAttributeTexture&&(this.edgeAttributeTexture.kill(),this.edgeAttributeTexture=null),Be(G,"kill",this,3)([])}}])})(Gt),T=v[p],C=v[y],D=q({paths:u,headLengthRatio:gt(T.length)?0:T.length,tailLengthRatio:gt(C.length)?0:C.length},e.label),P=Xo(D),k=function(){return{labelProgram:Sc(a,null,t,D),labelBackgroundProgram:gc(a,n,t,{shaderConfig:P})}},I=new ic(a,{paths:u,extremities:v,layers:c,nodeShapes:i,nodeLayers:o});return{edgeProgram:new _(a,null,t),createLabelPrograms:k,framePass:I}}function wc(a){return _e(a)==="object"&&"uniforms"in a&&Array.isArray(a.uniforms)}function Ac(a){return _e(a)==="object"&&"uniforms"in a&&"attributes"in a&&"glsl"in a}function Dc(a){return _e(a)==="object"&&"uniforms"in a&&"attributes"in a&&"segments"in a}function Rc(a){return _e(a)==="object"&&"uniforms"in a&&"attributes"in a&&"length"in a}function Cc(a){return _e(a)==="object"&&"uniforms"in a&&"attributes"in a&&"glsl"in a}function kc(a){return _e(a)==="object"&&"glsl"in a&&"name"in a&&!("uniforms"in a)}function Lc(a){return _e(a)==="object"&&"glsl"in a&&"name"in a&&!("uniforms"in a)}function Pc(a){return _e(a)==="object"&&"glsl"in a&&"name"in a&&!("uniforms"in a)}function Fc(a){if(wc(a))return a;if(kc(a))return{name:a.name,glsl:a.glsl,inradiusFactor:a.inradiusFactor,uniforms:[]};throw new Error("Invalid node shape specification: ".concat(JSON.stringify(a)))}function Ic(a){if(Ac(a))return a;if(Ui(a))return{name:a.name,glsl:a.glsl,uniforms:[],attributes:[]};throw new Error("Invalid node layer specification: ".concat(JSON.stringify(a)))}function Nc(a){if(Dc(a))return a;if(Lc(a))return{name:a.name,glsl:a.glsl,segments:a.segments,uniforms:[],attributes:[]};throw new Error("Invalid edge path specification: ".concat(JSON.stringify(a)))}function Mc(a){if(Cc(a))return a;if(Hi(a))return{name:a.name,glsl:a.glsl,uniforms:[],attributes:[]};throw new Error("Invalid edge layer specification: ".concat(JSON.stringify(a)))}function Gc(a){if(Rc(a))return a;if(Pc(a))return{name:a.name,glsl:a.glsl,length:a.length,widthFactor:a.widthFactor,margin:0,uniforms:[],attributes:[]};throw new Error("Invalid edge extremity specification: ".concat(JSON.stringify(a)))}function Ko(a){var n,t,e=(n=a?.shapes)!==null&&n!==void 0?n:En.shapes,r=(t=a?.layers)!==null&&t!==void 0?t:En.layers,i=e.map(Fc),o=r.map(Ic);if(i.length===0)throw new Error("At least one node shape must be specified.");if(o.length===0)throw new Error("At least one node layer must be specified.");return{shapes:i,layers:o}}function zc(a){var n,t,e,r=(n=a?.paths)!==null&&n!==void 0?n:Qt.paths,i=(t=a?.extremities)!==null&&t!==void 0?t:Qt.extremities,o=(e=a?.layers)!==null&&e!==void 0?e:Qt.layers,s=r.map(Nc),l=i.map(Gc).filter(function(u){return u!==null}),d=o.map(Mc);if(s.length===0)throw new Error("At least one edge path must be specified.");if(d.length===0)throw new Error("At least one edge layer must be specified.");return{paths:s,extremities:l,layers:d}}function Zo(a,n){var t={},e=V(a),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;i.variables&&Object.assign(t,i.variables)}}catch(o){e.e(o)}finally{e.f()}return Object.assign(t,n||{}),t}function Qo(a,n,t,e,r){var i=Ko(e),o=i.shapes,s=i.layers,l=Zo(o,e?.variables),d=Oo(a,n,t,{shapes:o,layers:s,label:e?.label,backdrop:e?.backdrop,labelAttachments:e?.labelAttachments},r);return q(q({},d),{},{variables:l})}function Jo(a,n,t,e,r,i){var o=zc(e),s=o.paths,l=o.extremities,d=o.layers,u=Ko(i),c=u.shapes,f=u.layers,h=Zo(s,e?.variables),v=Yo(a,n,t,{paths:s,extremities:l,layers:d,defaultHead:e?.defaultHead,defaultTail:e?.defaultTail,label:e?.label},r,c,f);return q(q({},v),{},{variables:h,paths:s})}var Bc=2;function es(a,n,t){var e=arguments.length>3&&arguments[3]!==void 0?arguments[3]:Bc,r=n.canvas,i=r.width,o=r.height,s=t.x,l=t.y,d=t.rowHeight,u=t.maxRowWidth,c={},f=[],h=V(a),v;try{for(h.s();!(v=h.n()).done;){var g=v.value,m=g.width+e,p=g.height+e,y=s+m>i,x=y?l+d:l;if(m>i||x+p>o){f.push(g);continue}y&&(u=Math.max(u,s),s=0,l+=d,d=p),g.draw(n,s,l),c[g.key]={x:s,y:l,width:g.width,height:g.height},s+=m,d=Math.max(d,p)}}catch(S){h.e(S)}finally{h.f()}return u=Math.max(u,s),{atlas:c,cursor:{x:s,y:l,rowHeight:d,maxRowWidth:u},remaining:f}}function Xe(a,n,t,e){var r=Object.defineProperty;try{r({},"",{})}catch{r=0}Xe=function(i,o,s,l){function d(u,c){Xe(i,u,function(f){return this._invoke(u,c,f)})}o?r?r(i,o,{value:s,enumerable:!l,configurable:!l,writable:!l}):i[o]=s:(d("next",0),d("throw",1),d("return",2))},Xe(a,n,t,e)}function Ye(){var a,n,t=typeof Symbol=="function"?Symbol:{},e=t.iterator||"@@iterator",r=t.toStringTag||"@@toStringTag";function i(h,v,g,m){var p=v&&v.prototype instanceof s?v:s,y=Object.create(p.prototype);return Xe(y,"_invoke",(function(x,S,_){var T,C,D,P=0,k=_||[],I=!1,L={p:0,n:0,v:a,a:G,f:G.bind(a,4),d:function(A,R){return T=A,C=0,D=a,L.n=R,o}};function G(A,R){for(C=A,D=R,n=0;!I&&P&&!z&&n<k.length;n++){var z,B=k[n],M=L.p,W=B[2];A>3?(z=W===R)&&(D=B[(C=B[4])?5:(C=3,3)],B[4]=B[5]=a):B[0]<=M&&((z=A<2&&M<B[1])?(C=0,L.v=R,L.n=B[1]):M<W&&(z=A<3||B[0]>R||R>W)&&(B[4]=A,B[5]=R,L.n=W,C=0))}if(z||A>1)return o;throw I=!0,R}return function(A,R,z){if(P>1)throw TypeError("Generator is already running");for(I&&R===1&&G(R,z),C=R,D=z;(n=C<2?a:D)||!I;){T||(C?(C>1&&(L.n=C<3?-1:D),G(C,D)):L.v=D);try{if(P=2,T){if(C||(A="next"),n=T[A]){if(!(n=n.call(T,D)))throw TypeError("iterator result is not an object");if(!n.done)return n;D=n.value,C<2&&(C=0)}else C===1&&(n=T.return)&&n.call(T),C<2&&(D=TypeError("The iterator does not provide a '"+A+"' method"),C=1);T=a}else if((n=(I=L.n<0)?D:x.call(S,L))!==o)break}catch(B){T=a,C=1,D=B}finally{P=1}}return{value:n,done:I}}})(h,g,m),!0),y}var o={};function s(){}function l(){}function d(){}n=Object.getPrototypeOf;var u=[][e]?n(n([][e]())):(Xe(n={},e,function(){return this}),n),c=d.prototype=s.prototype=Object.create(u);function f(h){return Object.setPrototypeOf?Object.setPrototypeOf(h,d):(h.__proto__=d,Xe(h,r,"GeneratorFunction")),h.prototype=Object.create(c),h}return l.prototype=d,Xe(c,"constructor",d),Xe(d,"constructor",l),l.displayName="GeneratorFunction",Xe(d,r,"GeneratorFunction"),Xe(c),Xe(c,r,"Generator"),Xe(c,e,function(){return this}),Xe(c,"toString",function(){return"[object Generator]"}),(Ye=function(){return{w:i,m:f}})()}function ts(a,n,t,e,r,i,o){try{var s=a[i](o),l=s.value}catch(d){return void t(d)}s.done?n(l):Promise.resolve(l).then(e,r)}function dn(a){return function(){var n=this,t=arguments;return new Promise(function(e,r){var i=a.apply(n,t);function o(l){ts(i,e,r,o,s,"next",l)}function s(l){ts(i,e,r,o,s,"throw",l)}o(void 0)})}}var Ra=new Map,ns=!1;function Wc(a){return new Promise(function(n,t){var e=new FileReader;e.onload=function(){return n(e.result)},e.onerror=t,e.readAsDataURL(a)})}function Oc(a){if(!Ra.has(a)){var n=fetch(a).then(function(t){return t.blob()}).then(Wc).catch(function(){return Ra.delete(a),null});Ra.set(a,n)}return Ra.get(a)}function Uc(a){return Er.apply(this,arguments)}function Er(){return Er=dn(Ye().m(function a(n){var t,e,r;return Ye().w(function(i){for(;;)switch(i.n){case 0:return t=document.createElement("div"),t.innerHTML=n,e=Array.from(t.querySelectorAll("img[src]")),r=e.filter(function(o){return!o.getAttribute("src").startsWith("data:")}),i.n=1,Promise.all(r.map((function(){var o=dn(Ye().m(function s(l){var d;return Ye().w(function(u){for(;;)switch(u.n){case 0:return u.n=1,Oc(l.getAttribute("src"));case 1:d=u.v,d&&l.setAttribute("src",d);case 2:return u.a(2)}},s)}));return function(s){return o.apply(this,arguments)}})()));case 1:return i.a(2,t.innerHTML)}},a)})),Er.apply(this,arguments)}function as(a){return wr.apply(this,arguments)}function wr(){return wr=dn(Ye().m(function a(n){var t,e,r,i,o,s,l,d,u,c,f,h,v,g=arguments;return Ye().w(function(m){for(;;)switch(m.n){case 0:if(t=g.length>1&&g[1]!==void 0?g[1]:1,e=n instanceof SVGElement?new XMLSerializer().serializeToString(n):n,r=new DOMParser,i=r.parseFromString(e,"image/svg+xml"),o=i.querySelector("svg"),o){m.n=1;break}return m.a(2,null);case 1:if(s=parseFloat(o.getAttribute("width")||""),l=parseFloat(o.getAttribute("height")||""),(!(s>0)||!(l>0))&&(d=o.getAttribute("viewBox"),d&&(u=d.trim().split(/[\s,]+/),s=parseFloat(u[2]),l=parseFloat(u[3]))),!(!(s>0)||!(l>0))){m.n=2;break}return console.warn("Sigma: SVG label attachment has no parseable dimensions — skipped."),m.a(2,null);case 2:return c=Math.ceil(s*t),f=Math.ceil(l*t),h=new Blob([e],{type:"image/svg+xml"}),v=URL.createObjectURL(h),m.a(2,new Promise(function(p){var y=new Image;y.onload=function(){var x=document.createElement("canvas");x.width=c,x.height=f,x.getContext("2d").drawImage(y,0,0,c,f),URL.revokeObjectURL(v);try{x.getContext("2d").getImageData(0,0,1,1)}catch(S){if(S instanceof DOMException&&S.name==="SecurityError"){ns||(ns=!0,console.warn('Sigma: A label attachment was skipped because the rendered canvas is tainted. SVG with <foreignObject> (used by the "html" attachment type) is blocked in Chromium and Safari. Use type: "canvas" with Canvas 2D rendering instead.')),p(null);return}throw S}p(x)},y.onerror=function(){URL.revokeObjectURL(v),p(null)},y.src=v}))}},a)})),wr.apply(this,arguments)}function Hc(a,n){var t=document.createElement("div");t.style.cssText="position:fixed;left:-99999px;top:0;visibility:hidden;width:max-content;height:max-content",t.innerHTML=(n?"<style>".concat(n,"</style>"):"")+a,document.body.appendChild(t);var e=t.getBoundingClientRect(),r=e.width,i=e.height;return document.body.removeChild(t),{width:Math.ceil(r),height:Math.ceil(i)}}function $c(a,n,t,e){return Ar.apply(this,arguments)}function Ar(){return Ar=dn(Ye().m(function a(n,t,e,r){var i,o,s,l,d,u,c,f,h=arguments;return Ye().w(function(v){for(;;)switch(v.n){case 0:return i=h.length>4&&h[4]!==void 0?h[4]:1,o=n instanceof HTMLElement?n.outerHTML:n,v.n=1,Uc(o);case 1:return s=v.v,(e==null||r==null)&&(l=Hc(s,t),e=e??l.width,r=r??l.height),d=Math.ceil(e*i),u=Math.ceil(r*i),c=t?"<style>".concat(t,"</style>"):"",f='<svg xmlns="http://www.w3.org/2000/svg" '+'width="'.concat(d,'" height="').concat(u,'" viewBox="0 0 ').concat(e," ").concat(r,'">')+'<foreignObject width="'.concat(e,'" height="').concat(r,'">')+'<body xmlns="http://www.w3.org/1999/xhtml" style="margin:0;padding:0">'.concat(c).concat(s,"</body>")+"</foreignObject></svg>",v.a(2,as(f,1))}},a)})),Ar.apply(this,arguments)}function Vc(a){return Dr.apply(this,arguments)}function Dr(){return Dr=dn(Ye().m(function a(n){var t,e=arguments,r;return Ye().w(function(i){for(;;)switch(i.n){case 0:t=e.length>1&&e[1]!==void 0?e[1]:1,r=n.type,i.n=r==="canvas"?1:r==="svg"?2:r==="html"?3:4;break;case 1:return i.a(2,n.canvas);case 2:return i.a(2,as(n.svg,t));case 3:return i.a(2,$c(n.html,n.css,n.width,n.height,t));case 4:return i.a(2)}},a)})),Dr.apply(this,arguments)}var ln=2048,rs=(function(){function a(n,t,e){ye(this,a),E(this,"cache",new Map),E(this,"pending",new Set),E(this,"atlas",{}),E(this,"glTexture",null),E(this,"dirty",!0),this.gl=n,this.renderers=t,this.scheduleRender=e,this.packCanvas=document.createElement("canvas"),this.packCanvas.width=ln,this.packCanvas.height=ln,this.packCtx=this.packCanvas.getContext("2d")}return be(a,[{key:"renderAttachment",value:function(t,e,r){var i=this,o="".concat(t,":").concat(e);if(!(this.cache.has(o)||this.pending.has(o))){var s=this.renderers[e];if(s){var l=s(r);if(l){this.pending.add(o);var d=r.pixelRatio;Promise.resolve(l).then((function(){var u=dn(Ye().m(function c(f){var h;return Ye().w(function(v){for(;;)switch(v.n){case 0:if(i.pending.has(o)){v.n=1;break}return v.a(2);case 1:if(i.pending.delete(o),f){v.n=2;break}return v.a(2);case 2:return v.n=3,Vc(f,d);case 3:if(h=v.v,!(!h||h.width===0||h.height===0)){v.n=4;break}return v.a(2);case 4:i.cache.set(o,{image:h,width:h.width,height:h.height}),i.dirty=!0,i.scheduleRender();case 5:return v.a(2)}},c)}));return function(c){return u.apply(this,arguments)}})())}}}}},{key:"regenerateAtlas",value:function(){if(this.dirty){this.dirty=!1;var t=[];if(this.cache.forEach(function(d,u){t.push({key:u,width:d.width,height:d.height,draw:function(f,h,v){f.drawImage(d.image,h,v)}})}),t.length===0){this.atlas={},this.deleteGLTexture();return}var e={x:0,y:0,rowHeight:0,maxRowWidth:0};this.packCtx.clearRect(0,0,ln,ln);var r=es(t,this.packCtx,e),i=r.atlas,o=r.remaining;this.atlas=i,o.length>0&&console.warn("Sigma: ".concat(o.length," label attachment(s) could not fit in the ").concat(ln,"x").concat(ln," atlas and will not be rendered.")),this.deleteGLTexture();var s=this.gl,l=s.createTexture();s.activeTexture(s.TEXTURE0+Pn),s.bindTexture(s.TEXTURE_2D,l),s.pixelStorei(s.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),s.texImage2D(s.TEXTURE_2D,0,s.RGBA,s.RGBA,s.UNSIGNED_BYTE,this.packCanvas),s.pixelStorei(s.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MIN_FILTER,s.LINEAR),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MAG_FILTER,s.LINEAR),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_WRAP_S,s.CLAMP_TO_EDGE),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_WRAP_T,s.CLAMP_TO_EDGE),this.glTexture=l}}},{key:"bindTexture",value:function(t){if(this.glTexture){var e=this.gl;e.activeTexture(e.TEXTURE0+t),e.bindTexture(e.TEXTURE_2D,this.glTexture)}}},{key:"getEntry",value:function(t,e){var r="".concat(t,":").concat(e);return this.atlas[r]||null}},{key:"invalidateNode",value:function(t){var e="".concat(t,":"),r=V(this.cache.keys()),i;try{for(r.s();!(i=r.n()).done;){var o=i.value;o.startsWith(e)&&(this.cache.delete(o),this.dirty=!0)}}catch(u){r.e(u)}finally{r.f()}var s=V(this.pending),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;d.startsWith(e)&&this.pending.delete(d)}}catch(u){s.e(u)}finally{s.f()}}},{key:"restore",value:function(){this.glTexture=null,this.dirty=!0}},{key:"clear",value:function(){this.cache.clear(),this.pending.clear(),this.atlas={},this.dirty=!0,this.deleteGLTexture()}},{key:"kill",value:function(){this.clear(),this.packCanvas=null,this.packCtx=null,this.gl=null}},{key:"deleteGLTexture",value:function(){this.glTexture&&(this.gl.deleteTexture(this.glTexture),this.glTexture=null)}}])})(),is=(function(){function a(n){ye(this,a),E(this,"buckets",new Map),E(this,"keyDepth",new Map);var t=V(n),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;this.buckets.set(r,new Set)}}catch(i){t.e(i)}finally{t.f()}}return be(a,[{key:"has",value:function(t){return this.keyDepth.has(t)}},{key:"getBucket",value:function(t){return this.buckets.get(t)}},{key:"set",value:function(t,e){var r,i=this.keyDepth.get(t);if(i!==e){var o=this.buckets.get(e);if(!o)throw new Error('Sigma: "'.concat(e,'" is not a declared depth layer'));i!==void 0&&((r=this.buckets.get(i))===null||r===void 0||r.delete(t)),o.add(t),this.keyDepth.set(t,e)}}},{key:"remove",value:function(t){var e=this.keyDepth.get(t);e!==void 0&&(this.buckets.get(e).delete(t),this.keyDepth.delete(t))}},{key:"clearAll",value:function(){var t=V(this.buckets.values()),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;r.clear()}}catch(i){t.e(i)}finally{t.f()}this.keyDepth.clear()}},{key:"getSorted",value:function(t,e){var r=this.buckets.get(t);if(!r||r.size===0)return[];for(var i=re(r),o=!1,s=e(i[0]),l=1,d=i.length;l<d;l++)if(e(i[l])!==s){o=!0;break}return o&&i.sort(function(u,c){return e(u)-e(c)}),i}}])})(),os=(function(a){function n(t,e){return ye(this,n),Fe(this,n,[t,2,e])}return Ie(n,a),be(n,[{key:"updateNode",value:function(e,r,i,o,s,l,d,u){var c=this.indexMap.get(e);if(c===void 0)throw new Error('Node "'.concat(e,'" not allocated in NodeDataTexture'));var f=bt(u),h=Se(f,4),v=h[0],g=h[1],m=h[2],p=h[3],y=c*2*4;this.data[y]=r,this.data[y+1]=i,this.data[y+2]=o,this.data[y+3]=s,this.data[y+4]=l,this.data[y+5]=d,this.data[y+6]=v*65536+g*256+m,this.data[y+7]=p/255,this.markDirty(c)}}])})(Sa),qc=1024,jc=1.5,Rr=(function(){function a(n,t){var e;if(ye(this,a),E(this,"texture",null),E(this,"framebuffer",null),!n.getExtension("EXT_color_buffer_float"))throw new Error("sigma: EXT_color_buffer_float is required for label/edge placement but is unavailable in this WebGL2 context.");this.gl=n,this.maxTextureSize=n.getParameter(n.MAX_TEXTURE_SIZE),this.channels=t.channels,this.capacity=this.roundUpToPowerOfTwo((e=t.initialCapacity)!==null&&e!==void 0?e:qc);var r=this.computeDimensions(this.capacity);this.textureWidth=r.width,this.textureHeight=r.height,this.create()}return be(a,[{key:"roundUpToPowerOfTwo",value:function(t){return Math.pow(2,Math.ceil(Math.log2(Math.max(1,t))))}},{key:"computeDimensions",value:function(t){var e=Math.min(t,this.maxTextureSize),r=Math.ceil(t/e);return{width:e,height:r}}},{key:"create",value:function(){var t=this.gl,e=this.channels===1?t.R32F:t.RGBA32F,r=this.channels===1?t.RED:t.RGBA;if(this.texture=t.createTexture(),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,this.texture),t.texImage2D(t.TEXTURE_2D,0,e,this.textureWidth,this.textureHeight,0,r,t.FLOAT,null),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),this.framebuffer=t.createFramebuffer(),t.bindFramebuffer(t.FRAMEBUFFER,this.framebuffer),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,this.texture,0),t.checkFramebufferStatus(t.FRAMEBUFFER)!==t.FRAMEBUFFER_COMPLETE)throw new Error("sigma: float framebuffer for frame-pass placement is incomplete.");t.bindFramebuffer(t.FRAMEBUFFER,null),t.bindTexture(t.TEXTURE_2D,null)}},{key:"ensureCapacity",value:function(t){if(!(t<=this.capacity)){var e=this.gl;this.capacity=this.roundUpToPowerOfTwo(Math.ceil(t*jc));var r=this.computeDimensions(this.capacity);this.textureWidth=r.width,this.textureHeight=r.height,this.texture&&e.deleteTexture(this.texture),this.framebuffer&&e.deleteFramebuffer(this.framebuffer),this.create()}}},{key:"bindAsRenderTarget",value:function(){var t=this.gl;t.bindFramebuffer(t.FRAMEBUFFER,this.framebuffer),t.viewport(0,0,this.textureWidth,this.textureHeight)}},{key:"bind",value:function(t){var e=this.gl;e.activeTexture(e.TEXTURE0+t),e.bindTexture(e.TEXTURE_2D,this.texture)}},{key:"getTexture",value:function(){return this.texture}},{key:"getTextureWidth",value:function(){return this.textureWidth}},{key:"getTextureHeight",value:function(){return this.textureHeight}},{key:"restore",value:function(){this.gl.getExtension("EXT_color_buffer_float"),this.create()}},{key:"kill",value:function(){var t=this.gl;this.texture&&(t.deleteTexture(this.texture),this.texture=null),this.framebuffer&&(t.deleteFramebuffer(this.framebuffer),this.framebuffer=null)}}])})(),ss=(function(a){function n(t,e){return ye(this,n),Fe(this,n,[t,2,e])}return Ie(n,a),be(n,[{key:"setExtremities",value:function(e,r,i){var o=e*this.TEXELS_PER_ITEM*4;this.data[o+0]=r,this.data[o+1]=i,this.markDirty(e)}},{key:"getSourceIndex",value:function(e){return this.data[e*this.TEXELS_PER_ITEM*4]}},{key:"getTargetIndex",value:function(e){return this.data[e*this.TEXELS_PER_ITEM*4+1]}},{key:"updateEdge",value:function(e,r,i,o){var s=arguments.length>4&&arguments[4]!==void 0?arguments[4]:0,l=arguments.length>5&&arguments[5]!==void 0?arguments[5]:0,d=arguments.length>6&&arguments[6]!==void 0?arguments[6]:0,u=e*this.TEXELS_PER_ITEM*4;this.data[u+2]=r,this.data[u+3]=0,this.data[u+4]=i,this.data[u+5]=o,this.data[u+6]=s,this.data[u+7]=(l&15)<<4|d&15,this.markDirty(e)}}])})(Sa);var Vf=Ht(yn()),qf=Ht(lr());function Xc(a,n){if(a==null)return{};var t={};for(var e in a)if({}.hasOwnProperty.call(a,e)){if(n.indexOf(e)!==-1)continue;t[e]=a[e]}return t}function ls(a,n){if(a==null)return{};var t,e,r=Xc(a,n);if(Object.getOwnPropertySymbols){var i=Object.getOwnPropertySymbols(a);for(e=0;e<i.length;e++)t=i[e],n.indexOf(t)===-1&&{}.propertyIsEnumerable.call(a,t)&&(r[t]=a[t])}return r}var Yc=["factor"],Kc=["factor"],ds=1.5,Cr={x:.5,y:.5,angle:0,ratio:1},us=(function(a){function n(){var t;ye(this,n);for(var e=arguments.length,r=new Array(e),i=0;i<e;i++)r[i]=arguments[i];return t=Fe(this,n,re(r)),E(t,"minRatio",null),E(t,"maxRatio",null),E(t,"enabled",!0),E(t,"enabledZooming",!0),E(t,"enabledPanning",!0),E(t,"enabledRotation",!0),E(t,"constrainState",null),E(t,"state",q({},Cr)),E(t,"previousState",q({},Cr)),E(t,"nextFrame",null),E(t,"currentAnimationFrom",null),E(t,"currentAnimationTo",null),E(t,"animationCallback",null),t}return Ie(n,a),be(n,[{key:"x",get:function(){return this.state.x}},{key:"y",get:function(){return this.state.y}},{key:"angle",get:function(){return this.state.angle}},{key:"ratio",get:function(){return this.state.ratio}},{key:"getState",value:function(){return q({},this.state)}},{key:"getPreviousState",value:function(){return q({},this.previousState)}},{key:"getBoundedRatio",value:function(e){var r=e;return typeof this.minRatio=="number"&&(r=Math.max(r,this.minRatio)),typeof this.maxRatio=="number"&&(r=Math.min(r,this.maxRatio)),r}},{key:"validateState",value:function(e){var r=this.getState();return this.enabledPanning&&typeof e.x=="number"&&(r.x=e.x),this.enabledPanning&&typeof e.y=="number"&&(r.y=e.y),this.enabledZooming&&typeof e.ratio=="number"&&(r.ratio=this.getBoundedRatio(e.ratio)),this.enabledRotation&&typeof e.angle=="number"&&(r.angle=e.angle),this.constrainState?this.constrainState(r):r}},{key:"isAnimating",value:function(){return this.nextFrame!==null}},{key:"setState",value:function(e){if(!this.enabled)return this;var r=this.validateState(e);return co(this.state,r)?this:(this.previousState=this.state,this.state=r,this.emit("updated",this.getState()),this)}},{key:"updateState",value:function(e){return this.setState(e(this.getState())),this}},{key:"animate",value:function(e,r){var i=this;return this.enabled?new Promise(function(o){return i.runAnimation(e,q(q({},go),r),o)}):Promise.resolve()}},{key:"cancelAnimation",value:function(){return this.nextFrame!==null&&(cancelAnimationFrame(this.nextFrame),this.nextFrame=null),this.resolveAnimation(),this.emitAnimationEnd(!1),this}},{key:"zoomIn",value:function(){var e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{},r=e.factor,i=r===void 0?ds:r,o=ls(e,Yc);return this.animate({ratio:this.ratio/i},o)}},{key:"zoomOut",value:function(){var e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:{},r=e.factor,i=r===void 0?ds:r,o=ls(e,Kc);return this.animate({ratio:this.ratio*i},o)}},{key:"reset",value:function(e){return this.animate(Cr,e)}},{key:"runAnimation",value:function(e,r,i){var o=this,s=ia(r.easing),l=Date.now(),d=this.getState(),u=this.validateState(e),c=function(){if(!o.enabled){o.cancelAnimation();return}var h=r.duration>0?(Date.now()-l)/r.duration:1;if(h>=1){o.nextFrame=null,o.setState(u),o.resolveAnimation(),o.emitAnimationEnd(!0);return}var v=s(h);o.setState({x:d.x+(u.x-d.x)*v,y:d.y+(u.y-d.y)*v,angle:d.angle+(u.angle-d.angle)*v,ratio:d.ratio+(u.ratio-d.ratio)*v}),o.nextFrame=requestAnimationFrame(c)};this.cancelAnimation(),this.currentAnimationFrom=d,this.currentAnimationTo=u,this.animationCallback=i,this.emit("animationStart",{from:d,to:u}),c()}},{key:"resolveAnimation",value:function(){var e=this.animationCallback;this.animationCallback=null,e&&e()}},{key:"emitAnimationEnd",value:function(e){var r=this.currentAnimationFrom,i=this.currentAnimationTo;!r||!i||(this.currentAnimationFrom=null,this.currentAnimationTo=null,this.emit("animationEnd",{from:r,to:i,completed:e}))}}],[{key:"from",value:function(e){var r=new n;return r.setState(e)}}])})(ua);function Ke(a,n){var t=n.getBoundingClientRect();return{x:a.clientX-t.left,y:a.clientY-t.top}}function dt(a,n){var t=q(q({},Ke(a,n)),{},{sigmaDefaultPrevented:!1,preventSigmaDefault:function(){t.sigmaDefaultPrevented=!0},original:a});return t}function zt(a){var n="x"in a?a:q(q({},a.touches[0]||a.previousTouches[0]),{},{original:a.original,sigmaDefaultPrevented:a.sigmaDefaultPrevented,preventSigmaDefault:function(){a.sigmaDefaultPrevented=!0,n.sigmaDefaultPrevented=!0}});return n}function Zc(a,n){var t=dt(a,n);return t.delta=ws(a),t}var Qc=2;function La(a){for(var n=[],t=0,e=Math.min(a.length,Qc);t<e;t++)n.push(a[t]);return n}function In(a,n,t){var e={touches:La(a.touches).map(function(r){return Ke(r,t)}),previousTouches:n.map(function(r){return Ke(r,t)}),sigmaDefaultPrevented:!1,preventSigmaDefault:function(){e.sigmaDefaultPrevented=!0},original:a};return e}function ws(a){if(typeof a.deltaY<"u")return a.deltaY*-3/360;if(typeof a.detail<"u")return a.detail/-9;throw new Error("Captor: could not extract delta from event.")}var As=(function(a){function n(t,e){var r;return ye(this,n),r=Fe(this,n),r.container=t,r.renderer=e,r}return Ie(n,a),be(n)})(ua),Jc=["doubleClickTimeout","doubleClickZoomingDuration","doubleClickZoomingRatio","dragTimeout","draggedEventsTolerance","enableCameraMouseRotation","gestureTarget","inertiaDuration","inertiaRatio","zoomDuration","zoomingRatio"],eh=Jc.reduce(function(a,n){return q(q({},a),{},E({},n,fa[n]))},{});function Nn(a){return a instanceof PointerEvent&&a.pointerType==="touch"}var th=(function(a){function n(t,e){var r;return ye(this,n),r=Fe(this,n,[t,e]),E(r,"enabled",!0),E(r,"draggedEvents",0),E(r,"downStartTime",null),E(r,"lastMouseX",null),E(r,"lastMouseY",null),E(r,"isMouseDown",!1),E(r,"isMoving",!1),E(r,"isPanningStage",!1),E(r,"movingTimeout",null),E(r,"startCameraState",null),E(r,"clicks",0),E(r,"doubleClickTimeout",null),E(r,"isRightMouseDown",!1),E(r,"startRotationAngle",null),E(r,"startCameraAngle",null),E(r,"currentWheelDirection",0),E(r,"lastWheelAnimationId",0),E(r,"settings",eh),r.handleRightClick=r.handleRightClick.bind(r),r.handleDown=r.handleDown.bind(r),r.handleUp=r.handleUp.bind(r),r.handleMove=r.handleMove.bind(r),r.handleWheel=r.handleWheel.bind(r),r.handleLeave=r.handleLeave.bind(r),r.handleEnter=r.handleEnter.bind(r),t.addEventListener("contextmenu",r.handleRightClick,{capture:!1}),t.addEventListener("pointerdown",r.handleDown,{capture:!1}),t.addEventListener("wheel",r.handleWheel,{capture:!1,passive:!1}),t.addEventListener("pointerleave",r.handleLeave,{capture:!1}),t.addEventListener("pointerenter",r.handleEnter,{capture:!1}),document.addEventListener("pointermove",r.handleMove,{capture:!1}),document.addEventListener("pointerup",r.handleUp,{capture:!1}),r}return Ie(n,a),be(n,[{key:"kill",value:function(){var e=this.container;e.removeEventListener("contextmenu",this.handleRightClick),e.removeEventListener("pointerdown",this.handleDown),e.removeEventListener("wheel",this.handleWheel),e.removeEventListener("pointerleave",this.handleLeave),e.removeEventListener("pointerenter",this.handleEnter),document.removeEventListener("pointermove",this.handleMove),document.removeEventListener("pointerup",this.handleUp)}},{key:"handleClick",value:function(e){var r=this;if(this.enabled){if(this.clicks++,this.clicks===2)return this.clicks=0,typeof this.doubleClickTimeout=="number"&&(clearTimeout(this.doubleClickTimeout),this.doubleClickTimeout=null),this.handleDoubleClick(e);setTimeout(function(){r.clicks=0,r.doubleClickTimeout=null},this.settings.doubleClickTimeout),this.draggedEvents<this.settings.draggedEventsTolerance&&this.emit("click",dt(e,this.container))}}},{key:"handleRightClick",value:function(e){this.enabled&&(this.settings.enableCameraMouseRotation&&e.preventDefault(),this.emit("rightClick",dt(e,this.container)))}},{key:"handleDoubleClick",value:function(e){if(this.enabled){e.preventDefault(),e.stopPropagation();var r=dt(e,this.container);if(this.emit("doubleClick",r),!r.sigmaDefaultPrevented){var i=this.renderer.getCamera(),o=i.getBoundedRatio(i.getState().ratio/this.settings.doubleClickZoomingRatio);i.animate(this.renderer.getViewportZoomedState(Ke(e,this.container),o),{easing:"quadraticInOut",duration:this.settings.doubleClickZoomingDuration})}}}},{key:"handleDown",value:function(e){if(!(!this.enabled||Nn(e))){if(e.button===0){this.startCameraState=this.renderer.getCamera().getState();var r=Ke(e,this.container),i=r.x,o=r.y;this.lastMouseX=i,this.lastMouseY=o,this.draggedEvents=0,this.downStartTime=Date.now(),this.isMouseDown=!0}if(e.button===2&&this.settings.enableCameraMouseRotation){var s=Ke(e,this.container),l=s.x,d=s.y,u=this.container.offsetWidth/2,c=this.container.offsetHeight/2;this.startRotationAngle=Math.atan2(d-c,l-u),this.startCameraAngle=this.renderer.getCamera().getState().angle,this.isRightMouseDown=!0}this.emit("mousedown",dt(e,this.container))}}},{key:"handleUp",value:function(e){var r=this;if(!(!this.enabled||Nn(e)||!this.isMouseDown&&!this.isRightMouseDown)){if(this.isRightMouseDown){this.isRightMouseDown=!1,this.startRotationAngle=null,this.startCameraAngle=null,this.emit("mouseup",dt(e,this.container));return}var i=this.renderer.getCamera();this.isMouseDown=!1,this.isPanningStage&&(this.isPanningStage=!1,this.renderer._setPanning(!1)),typeof this.movingTimeout=="number"&&(clearTimeout(this.movingTimeout),this.movingTimeout=null);var o=Ke(e,this.container),s=o.x,l=o.y,d=i.getState(),u=i.getPreviousState();this.isMoving?i.animate({x:d.x+this.settings.inertiaRatio*(d.x-u.x),y:d.y+this.settings.inertiaRatio*(d.y-u.y)},{duration:this.settings.inertiaDuration,easing:"quadraticOut"}):(this.lastMouseX!==s||this.lastMouseY!==l)&&i.setState({x:d.x,y:d.y}),this.isMoving=!1,setTimeout(function(){var c=r.draggedEvents>0;r.draggedEvents=0;var f=r.renderer.getSetting("hideEdgesOnMove")||r.renderer.getSetting("hideLabelsOnMove");c&&f&&r.renderer.refresh()},0),this.emit("mouseup",dt(e,this.container)),(e.target===this.container||e.composedPath()[0]===this.container)&&this.handleClick(e)}}},{key:"handleMove",value:function(e){var r=this;if(!(!this.enabled||Nn(e))){var i=dt(e,this.container);if(this.emit("mousemovebody",i),(e.target===this.container||e.composedPath()[0]===this.container)&&this.emit("mousemove",i),this.isMouseDown&&this.draggedEvents++,!i.sigmaDefaultPrevented){if(this.isMouseDown){this.isMoving=!0,typeof this.movingTimeout=="number"&&clearTimeout(this.movingTimeout),this.movingTimeout=window.setTimeout(function(){r.movingTimeout=null,r.isMoving=!1},this.settings.dragTimeout);var o=this.renderer.getCamera(),s=Ke(e,this.container),l=s.x,d=s.y,u=this.renderer.viewportToFramedGraph({x:this.lastMouseX,y:this.lastMouseY}),c=this.renderer.viewportToFramedGraph({x:l,y:d}),f=u.x-c.x,h=u.y-c.y,v=o.getState(),g=v.x+f,m=v.y+h;this.isPanningStage||(this.isPanningStage=!0,this.renderer._setPanning(!0)),o.setState({x:g,y:m}),this.lastMouseX=l,this.lastMouseY=d,e.preventDefault(),e.stopPropagation()}if(this.isRightMouseDown){var p=Ke(e,this.container),y=p.x,x=p.y,S=this.container.offsetWidth/2,_=this.container.offsetHeight/2,T=Math.atan2(x-_,y-S),C=T-this.startRotationAngle,D=this.renderer.getCamera();D.setState({angle:this.startCameraAngle+C}),e.preventDefault(),e.stopPropagation()}}}}},{key:"handleLeave",value:function(e){Nn(e)||this.emit("mouseleave",dt(e,this.container))}},{key:"handleEnter",value:function(e){Nn(e)||this.emit("mouseenter",dt(e,this.container))}},{key:"handleWheel",value:function(e){var r=this,i=this.renderer.getCamera();if(!(!this.enabled||!i.enabledZooming)){var o=Zc(e,this.container);if(this.emit("wheel",o),!o.sigmaDefaultPrevented){var s=this.settings.gestureTarget;if(s!=="page"){if(s==="shared"&&!e.ctrlKey&&!e.metaKey){this.renderer._showGestureHint("wheel");return}var l=ws(e);if(l){e.preventDefault(),e.stopPropagation();var d=i.getState().ratio,u=l>0?1/this.settings.zoomingRatio:this.settings.zoomingRatio,c=i.getBoundedRatio(d*u),f=l>0?1:-1,h=Date.now();if(d!==c&&!(this.currentWheelDirection===f&&this.lastWheelTriggerTime&&h-this.lastWheelTriggerTime<this.settings.zoomDuration/5)){var v=++this.lastWheelAnimationId;i.animate(this.renderer.getViewportZoomedState(Ke(e,this.container),c),{easing:"quadraticOut",duration:this.settings.zoomDuration}).then(function(){r.lastWheelAnimationId===v&&(r.currentWheelDirection=0)}),this.currentWheelDirection=f,this.lastWheelTriggerTime=h}}}}}}},{key:"setSettings",value:function(e){this.settings=e}}])})(As),nh=["dragTimeout","gestureTarget","inertiaDuration","inertiaRatio","doubleClickTimeout","doubleClickZoomingRatio","doubleClickZoomingDuration","tapMoveTolerance"],ah=nh.reduce(function(a,n){return q(q({},a),{},E({},n,fa[n]))},{}),rh=(function(a){function n(t,e){var r;return ye(this,n),r=Fe(this,n,[t,e]),E(r,"enabled",!0),E(r,"isMoving",!1),E(r,"hasMoved",!1),E(r,"wasMultiTouch",!1),E(r,"isPanningStage",!1),E(r,"isZoomingStage",!1),E(r,"touchMode",0),E(r,"startTouchesPositions",[]),E(r,"lastTouches",[]),E(r,"lastTap",null),E(r,"settings",ah),r.handleStart=r.handleStart.bind(r),r.handleLeave=r.handleLeave.bind(r),r.handleMove=r.handleMove.bind(r),t.addEventListener("touchstart",r.handleStart,{capture:!1}),t.addEventListener("touchcancel",r.handleLeave,{capture:!1}),document.addEventListener("touchend",r.handleLeave,{capture:!1,passive:!1}),document.addEventListener("touchmove",r.handleMove,{capture:!1,passive:!1}),r}return Ie(n,a),be(n,[{key:"kill",value:function(){var e=this.container;e.removeEventListener("touchstart",this.handleStart),e.removeEventListener("touchcancel",this.handleLeave),document.removeEventListener("touchend",this.handleLeave),document.removeEventListener("touchmove",this.handleMove)}},{key:"getDimensions",value:function(){return{width:this.container.offsetWidth,height:this.container.offsetHeight}}},{key:"doesCapture",value:function(e){var r=this.settings.gestureTarget;return r==="graph"?!0:r==="page"?!1:e>=2}},{key:"syncStageFlags",value:function(){var e=this.touchMode===1&&this.hasMoved,r=this.touchMode===2;e!==this.isPanningStage&&(this.isPanningStage=e,this.renderer._setPanning(e)),r!==this.isZoomingStage&&(this.isZoomingStage=r,this.renderer._setZooming(r))}},{key:"handleStart",value:function(e){var r=this;if(this.enabled){var i=La(e.touches);if(this.touchMode=i.length,this.startCameraState=this.renderer.getCamera().getState(),this.startTouchesPositions=i.map(function(h){return Ke(h,r.container)}),this.touchMode===2){var o=Se(this.startTouchesPositions,2),s=o[0],l=s.x,d=s.y,u=o[1],c=u.x,f=u.y;this.startTouchesAngle=Math.atan2(f-d,c-l),this.startTouchesDistance=Math.sqrt(Math.pow(c-l,2)+Math.pow(f-d,2))}this.syncStageFlags(),this.emit("touchdown",In(e,this.lastTouches,this.container)),this.lastTouches=i,this.lastTouchesPositions=this.startTouchesPositions,e.cancelable&&(this.doesCapture(e.touches.length)||this.renderer._hasNodeDrag())&&e.preventDefault()}}},{key:"handleLeave",value:function(e){if(!(!this.enabled||!this.startTouchesPositions.length)){e.cancelable&&this.doesCapture(this.touchMode)&&e.preventDefault(),this.movingTimeout&&(this.isMoving=!1,clearTimeout(this.movingTimeout));var r=!1;switch(this.touchMode){case 2:if(e.touches.length===1){this.handleStart(e),r=!0,this.wasMultiTouch=!0;break}case 1:if(this.isMoving){var i=this.renderer.getCamera(),o=i.getState(),s=i.getPreviousState();i.animate({x:o.x+this.settings.inertiaRatio*(o.x-s.x),y:o.y+this.settings.inertiaRatio*(o.y-s.y)},{duration:this.settings.inertiaDuration,easing:"quadraticOut"})}this.hasMoved=!1,this.isMoving=!1,this.touchMode=0;break}if(this.syncStageFlags(),this.emit("touchup",In(e,this.lastTouches,this.container)),!e.touches.length){var l=Ke(this.lastTouches[0],this.container),d=this.startTouchesPositions[0],u=Math.pow(l.x-d.x,2)+Math.pow(l.y-d.y,2),c=this.wasMultiTouch;if(this.wasMultiTouch=!1,!e.touches.length&&!c&&u<Math.pow(this.settings.tapMoveTolerance,2))if(this.lastTap&&Date.now()-this.lastTap.time<this.settings.doubleClickTimeout){var f=In(e,this.lastTouches,this.container);if(this.emit("doubletap",f),this.lastTap=null,!f.sigmaDefaultPrevented&&this.settings.gestureTarget!=="page"){var h=this.renderer.getCamera(),v=h.getBoundedRatio(h.getState().ratio/this.settings.doubleClickZoomingRatio);h.animate(this.renderer.getViewportZoomedState(l,v),{easing:"quadraticInOut",duration:this.settings.doubleClickZoomingDuration})}}else{var g=In(e,this.lastTouches,this.container);this.emit("tap",g),this.lastTap={time:Date.now(),position:g.touches[0]||g.previousTouches[0]}}}this.lastTouches=La(e.touches),r||(this.startTouchesPositions=[])}}},{key:"handleMove",value:function(e){var r=this;if(!(!this.enabled||!this.startTouchesPositions.length)){var i=this.doesCapture(e.touches.length);i&&e.preventDefault();var o=La(e.touches),s=o.map(function(ee){return Ke(ee,r.container)}),l=this.lastTouches;this.lastTouches=o,this.lastTouchesPositions=s;var d=In(e,l,this.container);if(this.emit("touchmove",d),!d.sigmaDefaultPrevented&&(this.hasMoved||(this.hasMoved=s.some(function(ee,he){var J=r.startTouchesPositions[he];return J&&(ee.x!==J.x||ee.y!==J.y)})),!!this.hasMoved)){if(!i){this.settings.gestureTarget==="shared"&&this.renderer._showGestureHint("touch");return}this.isMoving=!0,this.syncStageFlags(),this.movingTimeout&&clearTimeout(this.movingTimeout),this.movingTimeout=window.setTimeout(function(){r.isMoving=!1},this.settings.dragTimeout);var u=this.renderer.getCamera(),c=this.startCameraState,f=this.renderer.getSetting("stagePadding");switch(this.touchMode){case 1:{var h=this.renderer.viewportToFramedGraph((this.startTouchesPositions||[])[0]),v=h.x,g=h.y,m=this.renderer.viewportToFramedGraph(s[0]),p=m.x,y=m.y;u.setState({x:c.x+v-p,y:c.y+g-y});break}case 2:{var x={x:.5,y:.5,angle:0,ratio:1},S=s[0],_=S.x,T=S.y,C=s[1],D=C.x,P=C.y,k=Math.atan2(P-T,D-_)-this.startTouchesAngle,I=Math.hypot(P-T,D-_)/this.startTouchesDistance,L=u.getBoundedRatio(c.ratio/I);x.ratio=L,x.angle=c.angle+k;var G=this.getDimensions(),A=this.renderer.viewportToFramedGraph((this.startTouchesPositions||[])[0],{cameraState:c}),R=Math.min(G.width,G.height)-2*f,z=R/G.width,B=R/G.height,M=L/R,W=_-R/2/z,H=T-R/2/B,Y=ja({x:W,y:H},x.angle);W=Y.x,H=Y.y,x.x=A.x-W*M,x.y=A.y+H*M,u.setState(x);break}}}}}},{key:"setSettings",value:function(e){this.settings=e}}])})(As),ih=(function(){function a(n,t,e,r){ye(this,a),E(this,"pendingNode",null),E(this,"session",null),this.graph=n,this.viewportToGraph=t,this.setNodesState=e,this.emit=r}return be(a,[{key:"start",value:function(t,e,r,i,o){var s,l,d=this,u=r.getDraggedNodes(t),c=!1;if(this.emit("nodeDragStart",{node:t,allDraggedNodes:u,event:e,preventSigmaDefault:function(){c=!0}}),c)return!1;var f=this.graph,h=(s=r.getNodeDragPosition)!==null&&s!==void 0?s:function(S){return{x:f.getNodeAttribute(S,i),y:f.getNodeAttribute(S,o)}},v=new Map,g=V(u),m;try{for(g.s();!(m=g.n()).done;){var p=m.value;v.set(p,h(p))}}catch(S){g.e(S)}finally{g.f()}var y=r.dragPositionToAttributes,x=(l=r.setNodeDragPosition)!==null&&l!==void 0?l:y?function(S,_){return d.graph.mergeNodeAttributes(S,y(_,S))}:function(S,_){d.graph.setNodeAttribute(S,i,_.x),d.graph.setNodeAttribute(S,o,_.y)};return this.session={node:t,allNodes:u,startPosition:this.viewportToGraph(e),startNodePositions:v,setPosition:x},this.setNodesState(u,{isDragged:!0}),!0}},{key:"applyMove",value:function(t){var e=this.session,r=e.allNodes,i=e.startNodePositions,o=e.startPosition,s=e.setPosition,l=this.viewportToGraph(t),d={x:l.x-o.x,y:l.y-o.y},u=V(r),c;try{for(u.s();!(c=u.n()).done;){var f=c.value,h=i.get(f);!h||!this.graph.hasNode(f)||s(f,{x:h.x+d.x,y:h.y+d.y})}}catch(v){u.e(v)}finally{u.f()}}},{key:"end",value:function(){if(this.pendingNode=null,!this.session)return null;var t=this.session,e=t.node,r=t.allNodes;return this.setNodesState(r,{isDragged:!1}),this.session=null,{node:e,allNodes:r}}},{key:"removeNode",value:function(t){t===this.pendingNode&&(this.pendingNode=null),this.session&&(this.session.node===t?(this.setNodesState(this.session.allNodes,{isDragged:!1}),this.session=null):this.session.allNodes.includes(t)&&(this.session.allNodes=this.session.allNodes.filter(function(e){return e!==t}),this.session.startNodePositions.delete(t)))}},{key:"clear",value:function(){this.pendingNode=null,this.session=null}}])})(),oh=(function(){function a(n,t){ye(this,a),E(this,"groups",new Map),this.graph=n,this.onGroupChanged=t}return be(a,[{key:"getGroup",value:function(t,e){var r;return(r=this.groups.get(t<e?t:e))===null||r===void 0?void 0:r.get(t<e?e:t)}},{key:"setGroup",value:function(t,e,r){var i=t<e?t:e,o=t<e?e:t,s=this.groups.get(i);r?(s||this.groups.set(i,s=new Map),s.set(o,r)):s&&(s.delete(o),s.size===0&&this.groups.delete(i))}},{key:"sortGroup",value:function(t,e){var r=this;t.sort(function(i,o){var s=r.graph.source(i)===e||!r.graph.isDirected(i)?0:1,l=r.graph.source(o)===e||!r.graph.isDirected(o)?0:1;return s-l})}},{key:"register",value:function(t,e,r){var i,o=(i=this.getGroup(e,r))!==null&&i!==void 0?i:this.graph.edges(e,r).filter(function(s){return s!==t});o.includes(t)||o.push(t),!(o.length<2)&&(this.sortGroup(o,e<r?e:r),this.setGroup(e,r,o),this.onGroupChanged(o,o.length))}},{key:"unregister",value:function(t,e,r){var i=this.getGroup(e,r);if(i){var o=i.indexOf(t);o!==-1&&(i.splice(o,1),i.length<2&&this.setGroup(e,r,null),i.length>0&&this.onGroupChanged(i,i.length))}}},{key:"getSiblings",value:function(t,e,r){var i;return((i=this.getGroup(e,r))!==null&&i!==void 0?i:[]).filter(function(o){return o!==t})}},{key:"rebuild",value:function(t,e){this.groups.clear();for(var r=t.slice().sort(),i=new Set,o=1,s=r.length;o<s;o++)r[o]===r[o-1]&&i.add(r[o]);if(i.size!==0){for(var l=new Map,d=0,u=t.length;d<u;d++){var c=t[d];if(i.has(c)){var f=l.get(c);f||l.set(c,f=[]),f.push(e(d))}}var h=V(l.values()),v;try{for(h.s();!(v=h.n()).done;){var g=v.value,m=this.graph.source(g[0]),p=this.graph.target(g[0]);this.sortGroup(g,m<p?m:p),this.setGroup(m,p,g),this.onGroupChanged(g,g.length)}}catch(y){h.e(y)}finally{h.f()}}}},{key:"clear",value:function(){this.groups.clear()}}])})();function cs(a,n){var t;if(a===!1||a==="extend"||a==="separate")return a;var e=a[n];return e!==void 0?e:(t=a.default)!==null&&t!==void 0?t:!1}function hs(a){return a===!1?!1:a==="extend"||a==="separate"?!0:Object.values(a).some(function(n){return n==="extend"||n==="separate"})}function fs(a){return a==="separate"?!0:a===!1||a==="extend"?!1:a.default==="separate"?!0:Object.values(a).includes("separate")}var $e={node:{parent:null,eventSuffix:"Node",payloadKey:"node",isEnabled:function(){return!0},writesPickingThisFrame:function(){return!0},setHover:function(n,t,e){return n.setNodeState(t,{isHovered:e})},getCursor:function(n,t){var e;return(e=n.nodeDataCache[t])===null||e===void 0?void 0:e.cursor},isHitValid:function(n,t){var e;return((e=n.nodeDataCache[t])===null||e===void 0?void 0:e.visibility)!=="hidden"}},edge:{parent:null,eventSuffix:"Edge",payloadKey:"edge",isEnabled:function(n){return!!n.settings.enableEdgeEvents},writesPickingThisFrame:function(n){return!!n.settings.enableEdgeEvents},setHover:function(n,t,e){return n.setEdgeState(t,{isHovered:e})},getCursor:function(n,t){var e,r,i;return(e=n.edgeData[(r=(i=n.edgeDataTexture)===null||i===void 0?void 0:i.getIndex(t))!==null&&r!==void 0?r:-1])===null||e===void 0?void 0:e.cursor}},nodeLabel:{parent:"node",eventSuffix:"NodeLabel",payloadKey:"node",isEnabled:function(n){return fs(n.settings.nodeLabelEvents)},writesPickingThisFrame:function(n){return hs(n.settings.nodeLabelEvents)},setHover:function(n,t,e){return n.setNodeState(t,{isLabelHovered:e})},getCursor:function(n,t){var e;return(e=n.nodeDataCache[t])===null||e===void 0?void 0:e.labelCursor},resolveForVerb:function(n,t,e){var r=cs(e.settings.nodeLabelEvents,t);return r===!1?null:r==="extend"?{kind:"node",key:n.key}:n}},edgeLabel:{parent:"edge",eventSuffix:"EdgeLabel",payloadKey:"edge",isEnabled:function(n){return fs(n.settings.edgeLabelEvents)},writesPickingThisFrame:function(n){return hs(n.settings.edgeLabelEvents)},setHover:function(n,t,e){return n.setEdgeState(t,{isLabelHovered:e})},getCursor:function(n,t){var e,r,i;return(e=n.edgeData[(r=(i=n.edgeDataTexture)===null||i===void 0?void 0:i.getIndex(t))!==null&&r!==void 0?r:-1])===null||e===void 0?void 0:e.labelCursor},resolveForVerb:function(n,t,e){var r=cs(e.settings.edgeLabelEvents,t);return r===!1?null:r==="extend"?{kind:"edge",key:n.key}:n}}},Wt=["node","edge","nodeLabel","edgeLabel"];function sh(a){return{offsets:{node:1,edge:1,nodeLabel:1,edgeLabel:1},keys:{node:[],edge:[],nodeLabel:[],edgeLabel:[]},indexOf:a}}function Et(a,n,t){var e,r=a.keys[n];if(r.length===0)return 0;var i=a.indexOf[(e=$e[n].parent)!==null&&e!==void 0?e:n](t);return i>=0&&r[i]===t?a.offsets[n]+i:0}function gs(a,n){var t=V(Wt),e;try{for(t.s();!(e=t.n()).done;){var r=e.value,i=n-a.offsets[r],o=a.keys[r];if(!(i<0||i>=o.length)){var s=o[i];return s===void 0?null:{kind:r,key:s}}}}catch(l){t.e(l)}finally{t.f()}return null}function Ca(a,n){var t=V(Wt),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;(r===n||$e[r].parent===n)&&(a.keys[r]=[])}}catch(d){t.e(d)}finally{t.f()}var i=1,o=V(Wt),s;try{for(o.s();!(s=o.n()).done;){var l=s.value;if(l===n)break;i+=a.keys[l].length}}catch(d){o.e(d)}finally{o.f()}a.offsets[n]=i}function ps(a,n,t){var e=a.keys[n];return e.push(t),a.offsets[n]+e.length-1}function vs(a,n,t){var e=a.indexOf[n](t),r=a.keys[n];e>=0&&r[e]===t&&(r[e]=void 0)}function lh(a,n){var t=1,e=V(Wt),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;$e[i].parent===null&&(t=Math.max(t,a.offsets[i]+a.keys[i].length))}}catch(u){e.e(u)}finally{e.f()}var o=V(Wt),s;try{for(o.s();!(s=o.n()).done;){var l=s.value,d=$e[l];d.parent!==null&&(a.offsets[l]=t,a.keys[l]=d.isEnabled(n)?a.keys[d.parent]:[],t+=a.keys[l].length)}}catch(u){o.e(u)}finally{o.f()}}function dh(a){return{offsets:q({},a.offsets),keys:q({},a.keys)}}function uh(a,n){var t=V(Wt),e;try{for(t.s();!(e=t.n()).done;){var r=e.value,i=a.keys[r],o=n.keys[r];if(i.length!==o.length)return!1;if(i.length!==0){if(a.offsets[r]!==n.offsets[r])return!1;if(i!==o){for(var s=0,l=i.length;s<l;s++)if(i[s]!==o[s])return!1}}}}catch(d){t.e(d)}finally{t.f()}return!0}function ms(a,n,t){$e[n.kind].setHover(a,n.key,t)}function ch(a,n){return $e[n.kind].getCursor(a,n.key)}function Mn(a,n){return"".concat(n).concat($e[a].eventSuffix)}function Gn(a,n){return q(q({},n),{},E({},$e[a.kind].payloadKey,a.key))}function hh(a,n,t){var e=$e[n.kind].resolveForVerb;return e?e(n,t,a):n}function fh(a,n){var t=$e[n.kind].isHitValid;return t?t(a,n.key):!0}function kr(a){return Wt.filter(function(n){return n===a||$e[n].parent===a})}function Ds(a,n,t){return n&&(n=hh(a,n,t)),n&&!fh(a,n)&&(n=null),n}function Lr(a,n,t){var e=t==="wheel"?a.stateManager.hovered:a.getHitAtPosition(n);return Ds(a,e,t)}function gh(a,n){return!a||!n?a===n:a.kind===n.kind&&a.key===n.key}function Rs(a,n,t){var e={event:t,preventSigmaDefault:function(){return t.preventSigmaDefault()}},r=a.dragManager.session,i=r?{kind:"node",key:r.node}:Ds(a,n,"enter"),o=a.stateManager,s=o.hovered;gh(s,i)||(s&&(ms(a,s,!1),a.emit(Mn(s.kind,"leave"),Gn(s,e))),o.setHovered(i),i&&(ms(a,i,!0),a.emit(Mn(i.kind,"enter"),Gn(i,e))),a.updateContainerCursor())}function ph(a,n,t,e){e.handleResize=function(){return a.scheduleRender()},window.addEventListener("resize",e.handleResize),e.handleMove=function(i){a.hoverResolver.pointerMoved(zt(i))},e.handleMoveBody=function(i){var o=zt(i),s=a.dragManager;if(s.pendingNode&&!s.session){var l=a.nodeStyleAnalysis,d=l.xAttribute,u=l.yAttribute,c=a.settings;s.start(s.pendingNode,o,c,d||"x",u||"y"),s.pendingNode=null}s.session&&(s.applyMove(o),a.emit("nodeDrag",{node:s.session.node,allDraggedNodes:s.session.allNodes,event:o}),o.preventSigmaDefault()),a.emit("moveBody",{event:o,preventSigmaDefault:function(){return o.preventSigmaDefault()}})},e.handleLeave=function(i){var o=zt(i),s={event:o,preventSigmaDefault:function(){return o.preventSigmaDefault()}};a.hoverResolver.pointerLeft(),Rs(a,null,o),a.emit("leaveStage",s)},e.handleEnter=function(i){var o=zt(i);a.emit("enterStage",{event:o,preventSigmaDefault:function(){return o.preventSigmaDefault()}})};var r=function(o){return function(s){var l=zt(s),d={event:l,preventSigmaDefault:function(){return l.preventSigmaDefault()}},u=Lr(a,l,o);if(u){a.emit(Mn(u.kind,o),Gn(u,d));return}a.emit("".concat(o,"Stage"),d)}};e.handleClick=r("click"),e.handleRightClick=r("rightClick"),e.handleDoubleClick=r("doubleClick"),e.handleWheel=r("wheel"),e.handleDown=function(i){var o=zt(i),s={event:o,preventSigmaDefault:function(){return o.preventSigmaDefault()}},l=Lr(a,o,"down");if(l){l.kind==="node"&&a.settings.enableNodeDrag&&(a.dragManager.pendingNode=l.key),a.emit(Mn(l.kind,"down"),Gn(l,s));return}a.emit("downStage",s)},e.handleUp=function(i){var o=zt(i),s={event:o,preventSigmaDefault:function(){return o.preventSigmaDefault()}},l=a.dragManager.end();l&&a.emit("nodeDragEnd",q({node:l.node,allDraggedNodes:l.allNodes},s));var d=Lr(a,o,"up");if(d){a.emit(Mn(d.kind,"up"),Gn(d,s));return}a.emit("upStage",s)},n.on("mousemove",e.handleMove),n.on("mousemovebody",e.handleMoveBody),n.on("click",e.handleClick),n.on("rightClick",e.handleRightClick),n.on("doubleClick",e.handleDoubleClick),n.on("wheel",e.handleWheel),n.on("mousedown",e.handleDown),n.on("mouseup",e.handleUp),n.on("mouseleave",e.handleLeave),n.on("mouseenter",e.handleEnter),t.on("touchdown",e.handleDown),t.on("touchdown",e.handleMove),t.on("touchup",e.handleUp),t.on("touchmove",e.handleMove),t.on("tap",e.handleClick),t.on("doubletap",e.handleDoubleClick),t.on("touchmove",e.handleMoveBody)}function vh(a,n){var t=a.graph,e=new Set(["x","y","zIndex","type"]);n.eachNodeAttributesUpdatedGraphUpdate=function(r){var i,o=(i=r.hints)===null||i===void 0?void 0:i.attributes;if(!(o&&a.moveNodes(t.nodes(),o))){var s=!o||o.some(function(l){return e.has(l)});a.refresh({partialGraph:{nodes:t.nodes()},skipIndexation:!s,schedule:!0})}},n.eachEdgeAttributesUpdatedGraphUpdate=function(r){var i,o=(i=r.hints)===null||i===void 0?void 0:i.attributes,s=o&&["zIndex","type"].some(function(l){return o?.includes(l)});a.refresh({partialGraph:{edges:t.edges()},skipIndexation:!s,schedule:!0})},n.addNodeGraphUpdate=function(r){a.refresh({partialGraph:{nodes:[r.key]},skipIndexation:!1,schedule:!0})},n.updateNodeGraphUpdate=function(r){a.refresh({partialGraph:{nodes:[r.key]},skipIndexation:!1,schedule:!0})},n.dropNodeGraphUpdate=function(r){a.removeNode(r.key),a.scheduleProcess()},n.addEdgeGraphUpdate=function(r){var i=r.key;a.markNodesDirty([r.source,r.target]),a.edgeGroups.register(i,r.source,r.target);var o=a.edgeGroups.getSiblings(i,r.source,r.target);a.refresh({partialGraph:{edges:[i].concat(re(o))},schedule:!0})},n.updateEdgeGraphUpdate=function(r){a.refresh({partialGraph:{edges:[r.key]},skipIndexation:!1,schedule:!0})},n.dropEdgeGraphUpdate=function(r){var i=r.key;a.markNodesDirty([r.source,r.target]);var o=a.edgeGroups.getSiblings(i,r.source,r.target);a.edgeGroups.unregister(i,r.source,r.target),a.removeEdge(i);var s=V(o),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;a.addEdge(d)}}catch(u){s.e(u)}finally{s.f()}a.scheduleProcess()},n.clearEdgesGraphUpdate=function(){a.clearEdgeState(),a.clearEdgeIndices(),a.refresh({schedule:!0})},n.clearGraphUpdate=function(){a.clearEdgeState(),a.clearNodeState(),a.clearEdgeIndices(),a.clearNodeIndices(),a.refresh({schedule:!0})},t.on("nodeAdded",n.addNodeGraphUpdate),t.on("nodeDropped",n.dropNodeGraphUpdate),t.on("nodeAttributesUpdated",n.updateNodeGraphUpdate),t.on("eachNodeAttributesUpdated",n.eachNodeAttributesUpdatedGraphUpdate),t.on("edgeAdded",n.addEdgeGraphUpdate),t.on("edgeDropped",n.dropEdgeGraphUpdate),t.on("edgeAttributesUpdated",n.updateEdgeGraphUpdate),t.on("eachEdgeAttributesUpdated",n.eachEdgeAttributesUpdatedGraphUpdate),t.on("edgesCleared",n.clearEdgesGraphUpdate),t.on("cleared",n.clearGraphUpdate)}function mh(a,n){a.removeListener("nodeAdded",n.addNodeGraphUpdate),a.removeListener("nodeDropped",n.dropNodeGraphUpdate),a.removeListener("nodeAttributesUpdated",n.updateNodeGraphUpdate),a.removeListener("eachNodeAttributesUpdated",n.eachNodeAttributesUpdatedGraphUpdate),a.removeListener("edgeAdded",n.addEdgeGraphUpdate),a.removeListener("edgeDropped",n.dropEdgeGraphUpdate),a.removeListener("edgeAttributesUpdated",n.updateEdgeGraphUpdate),a.removeListener("eachEdgeAttributesUpdated",n.eachEdgeAttributesUpdatedGraphUpdate),a.removeListener("edgesCleared",n.clearEdgesGraphUpdate),a.removeListener("cleared",n.clearGraphUpdate)}var yh={x:.5,y:.5,angle:0,ratio:1},bh=8,xh=.001;function _h(a){var n=a.coords,t=a.nodeData,e=a.dimensions,r=a.stagePadding,i=a.zoomToSizeRatioFunction,o=a.itemSizesReference,s=a.minNodeSize,l=a.fitLabels,d=a.nodeLabelBox,u=Object.keys(n);if(!u.length)return a.extent;for(var c=i(1)||1,f=o==="positions",h=e.width,v=e.height,g=a.extent,m=0;m<bh;m++){for(var p=ha(g),y={width:g.x[1]-g.x[0]||1,height:g.y[1]-g.y[0]||1},x=yt(yh,e,y,r),S=ys(x,p({x:0,y:0}),h,v),_=ys(x,p({x:1,y:0}),h,v),T=Math.hypot(_.x-S.x,_.y-S.y)||1,C=1/0,D=-1/0,P=1/0,k=-1/0,I=0,L=u.length;I<L;I++){var G=u[I],A=t[G],R=Math.max(A.size/c*(f?T:1),s),z=-R,B=R,M=-R,W=R;if(l){var H=d(A,R);H&&(H.minX<z&&(z=H.minX),H.maxX>B&&(B=H.maxX),H.minY<M&&(M=H.minY),H.maxY>W&&(W=H.maxY))}var Y=n[G],ee=Y.x,he=Y.y;C=Math.min(C,ee+z/T),D=Math.max(D,ee+B/T),P=Math.min(P,he-W/T),k=Math.max(k,he-M/T)}var J={x:[C,D],y:[P,k]},ue=Math.max(J.x[1]-J.x[0],J.y[1]-J.y[0])||1,Re=Math.max(Math.abs(J.x[0]-g.x[0]),Math.abs(J.x[1]-g.x[1]),Math.abs(J.y[0]-g.y[0]),Math.abs(J.y[1]-g.y[1]));if(g=J,Re/ue<xh)break}return g}function ys(a,n,t,e){var r=Kt(a,n);return{x:(1+r.x)*t/2,y:(1-r.y)*e/2}}var Th=typeof navigator<"u"&&/Mac|iP(hone|ad|od)/.test(navigator.platform),Sh=1500,Eh=`.sigma-gesture-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 1em;
  background: #00000066;
  color: #ffffff;
  font-size: 1em;
  pointer-events: none;
  transition: opacity 0.1s;
}`;function bs(a){var n,t,e=en("style");e.textContent=a,document.head.appendChild(e);var r=((n=(t=e.sheet)===null||t===void 0?void 0:t.cssRules.length)!==null&&n!==void 0?n:0)>0;return e.remove(),r}var Bt=null;function wh(){return Bt===null&&(Bt=Eh,bs("@scope {}")&&(Bt=`@scope {
`.concat(Bt,`
}`)),bs("@layer sigma-gesture-hint {}")&&(Bt=`@layer sigma-gesture-hint {
`.concat(Bt,`
}`))),Bt}var Ah=(function(){function a(n){ye(this,a),E(this,"hideTimeout",null),this.styleElement=en("style"),this.styleElement.textContent=wh(),n.appendChild(this.styleElement),this.element=en("div",{opacity:"0"},{class:"sigma-gesture-hint"}),n.appendChild(this.element)}return be(a,[{key:"show",value:function(t,e){var r=this,i=t==="touch"?e.sharedGestureTouchMessage:Th?e.sharedGestureAppleWheelMessage:e.sharedGestureWheelMessage;i&&(this.element.textContent=i,this.element.style.opacity="1",typeof this.hideTimeout=="number"&&clearTimeout(this.hideTimeout),this.hideTimeout=window.setTimeout(function(){r.hideTimeout=null,r.element.style.opacity="0"},Sh))}},{key:"kill",value:function(){typeof this.hideTimeout=="number"&&clearTimeout(this.hideTimeout),this.styleElement.remove(),this.element.remove()}}])})(),Dh=(function(){function a(n){ye(this,a),E(this,"readBuffer",null),E(this,"fence",null),E(this,"result",new Uint8Array(4)),E(this,"generation",0),E(this,"readGeneration",0),E(this,"lastEvent",null),E(this,"active",!1),E(this,"dirty",!1),E(this,"rafId",null),E(this,"killed",!1),this.options=n}return be(a,[{key:"pointerMoved",value:function(t){this.lastEvent=t,this.active=!0,!this.options.isRenderPending()&&this.request()}},{key:"pointerLeft",value:function(){this.active=!1,this.dirty=!1}},{key:"frameRendered",value:function(){this.request()}},{key:"invalidate",value:function(){this.generation++}},{key:"request",value:function(){if(!(this.killed||!this.active||!this.lastEvent)){if(this.fence){this.dirty=!0;return}this.startRead()}}},{key:"startRead",value:function(){var t=this.options,e=t.gl,r=t.getFrameBuffer,i=t.getPixelRatio,o=t.getDownSizingRatio;this.readGeneration=this.generation;var s=this.lastEvent,l=Xa(e,s.x,s.y,i(),o()),d=Se(l,2),u=d[0],c=d[1];this.readBuffer||(this.readBuffer=e.createBuffer()),e.bindFramebuffer(e.FRAMEBUFFER,r()),e.bindBuffer(e.PIXEL_PACK_BUFFER,this.readBuffer),e.bufferData(e.PIXEL_PACK_BUFFER,4,e.STREAM_READ),e.readPixels(u,c,1,1,e.RGBA,e.UNSIGNED_BYTE,0),e.bindBuffer(e.PIXEL_PACK_BUFFER,null),e.bindFramebuffer(e.FRAMEBUFFER,null),this.fence=e.fenceSync(e.SYNC_GPU_COMMANDS_COMPLETE,0),e.flush(),this.schedulePoll(s)}},{key:"schedulePoll",value:function(t){var e=this;this.rafId=requestAnimationFrame(function(){e.rafId=null,e.poll(t)})}},{key:"poll",value:function(t){var e=this.options,r=e.gl,i=e.onIndex;if(!(this.killed||!this.fence)){var o=r.clientWaitSync(this.fence,0,0);if(o===r.TIMEOUT_EXPIRED){this.schedulePoll(t);return}if(r.deleteSync(this.fence),this.fence=null,o!==r.WAIT_FAILED&&this.readGeneration===this.generation){r.bindBuffer(r.PIXEL_PACK_BUFFER,this.readBuffer),r.getBufferSubData(r.PIXEL_PACK_BUFFER,0,this.result),r.bindBuffer(r.PIXEL_PACK_BUFFER,null);var s=Se(this.result,4),l=s[0],d=s[1],u=s[2],c=s[3];this.active&&i(Ya(l,d,u,c),t)}this.dirty&&(this.dirty=!1,this.active&&this.lastEvent&&!this.options.isRenderPending()&&this.startRead())}}},{key:"reset",value:function(){this.rafId!==null&&cancelAnimationFrame(this.rafId),this.rafId=null,this.fence=null,this.readBuffer=null,this.dirty=!1}},{key:"kill",value:function(){this.killed=!0,this.rafId!==null&&cancelAnimationFrame(this.rafId),this.rafId=null;var t=this.options.gl;this.fence&&t.deleteSync(this.fence),this.fence=null,this.readBuffer&&t.deleteBuffer(this.readBuffer),this.readBuffer=null}}])})(),xs=(function(){function a(n,t){ye(this,a),this.key=n,this.size=t}return be(a,null,[{key:"compare",value:function(t,e){return t.size>e.size?-1:t.size<e.size||t.key>e.key?1:-1}}])})(),ka=(function(){function a(){ye(this,a),E(this,"width",0),E(this,"height",0),E(this,"cellSize",0),E(this,"columns",0),E(this,"rows",0),E(this,"cells",{})}return be(a,[{key:"resizeAndClear",value:function(t,e){this.width=t.width,this.height=t.height,this.cellSize=e,this.columns=Math.ceil(t.width/e),this.rows=Math.ceil(t.height/e),this.cells={}}},{key:"getIndex",value:function(t){var e=Math.floor(t.x/this.cellSize),r=Math.floor(t.y/this.cellSize);return r*this.columns+e}},{key:"add",value:function(t,e,r){var i=new xs(t,e),o=this.getIndex(r),s=this.cells[o];s||(s=[],this.cells[o]=s),s.push(i)}},{key:"organize",value:function(){for(var t in this.cells){var e=this.cells[t];e.sort(xs.compare)}}},{key:"getLabelsToDisplay",value:function(t,e,r){var i=this.cellSize*this.cellSize,o=i/t/t,s=o*e/i,l=Math.ceil(s),d=[];if(r)for(var u=Math.max(0,Math.floor(r.x1/this.cellSize)),c=Math.min(this.columns-1,Math.floor(r.x2/this.cellSize)),f=Math.max(0,Math.floor(r.y1/this.cellSize)),h=Math.min(this.rows-1,Math.floor(r.y2/this.cellSize)),v=f;v<=h;v++)for(var g=u;g<=c;g++){var m=v*this.columns+g,p=this.cells[m];if(p)for(var y=0;y<Math.min(l,p.length);y++)d.push(p[y].key)}else for(var x in this.cells)for(var S=this.cells[x],_=0;_<Math.min(l,S.length);_++)d.push(S[_].key);return d}}])})();function Rh(a){var n=a.graph,t=a.hoveredNode,e=a.highlightedNodes,r=a.displayedNodeLabels,i=new Set,o=new Set(e);t&&o.add(t);var s=V(o),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;n.hasNode(d)&&n.forEachEdge(d,function(h){i.add(h)})}}catch(h){s.e(h)}finally{s.f()}var u=V(r),c;try{var f=function(){var v=c.value;if(o.has(v))return 1;n.forEachEdge(v,function(g,m,p,y){var x=p===v?y:p;r.has(x)&&i.add(g)})};for(u.s();!(c=u.n()).done;)f()}catch(h){u.e(h)}finally{u.f()}return Array.from(i)}var un=150,cn=50,Ch={both:0,node:1,label:2},kh={over:0,above:1,below:2,auto:3},Lh=3,Ph=(function(){function a(n){ye(this,a),E(this,"labelGrid",new ka),E(this,"edgeAnchorGrid",new ka),E(this,"displayedNodeLabels",new Set),E(this,"displayedEdgeLabels",new Set),E(this,"edgeLabelCandidates",[]),E(this,"renderedNodeLabels",new Set),E(this,"labelSizeCache",new Map),E(this,"framePassPoints",new Float32Array(0)),E(this,"labelsDirty",!0),E(this,"nodeLabelsBufferDepth",null),E(this,"edgeLabelsBufferDepth",null),this.internals=n}return be(a,[{key:"resetFrame",value:function(){this.displayedNodeLabels=new Set,this.renderedNodeLabels=new Set,this.labelSizeCache.clear()}},{key:"clearEdgeLabels",value:function(){this.displayedEdgeLabels=new Set}},{key:"resetLabelGrid",value:function(){this.labelGrid=new ka,this.edgeAnchorGrid=new ka}},{key:"processWebGLLabels",value:function(t){for(var e,r=this.internals,i=r.labelProgram,o=r.primitives,s=r.nodeDataCache,l=(o==null||(e=o.nodes)===null||e===void 0||(e=e.label)===null||e===void 0||(e=e.font)===null||e===void 0?void 0:e.family)||"sans-serif",d=new Map,u=0,c=t.length;u<c;u++){var f=t[u],h=s[f];if(!(h.visibility==="hidden"||!h.label)){var v=h.labelFont||l,g=d.get(v);g?g.push(h.label):d.set(v,[h.label])}}var m=V(d),p;try{for(m.s();!(p=m.n()).done;){var y=Se(p.value,2),x=y[0],S=y[1],_=pa(x),T=_.family,C=_.weight,D=_.style,P=i.registerFont(T,C,D);i.ensureGlyphsReady(S,P)}}catch(k){m.e(k)}finally{m.f()}}},{key:"measureNodeLabel",value:function(t){var e,r;if(!t.label)return{width:0,height:0,textHeight:0};var i=this.internals,o=i.labelProgram,s=i.primitives,l=(e=t.labelSize)!==null&&e!==void 0?e:14,d=t.labelFont||(s==null||(r=s.nodes)===null||r===void 0||(r=r.label)===null||r===void 0||(r=r.font)===null||r===void 0?void 0:r.family)||"sans-serif",u="".concat(t.label,"|").concat(l,"|").concat(d);if(this.labelSizeCache.has(u))return this.labelSizeCache.get(u);var c=pa(d),f=c.family,h=c.weight,v=c.style,g=o.registerFont(f,h,v),m=o.measureLabel(t.label,l,g);return this.labelSizeCache.set(u,m),m}},{key:"nodeLabelBox",value:function(t,e){var r,i,o,s,l;if(t.visibility==="hidden"||t.labelVisibility==="hidden")return null;var d=this.measureNodeLabel(t),u=d.width,c=d.height,f=d.textHeight;if(!u)return null;var h=(r=(i=this.internals.primitives)===null||i===void 0||(i=i.nodes)===null||i===void 0||(i=i.label)===null||i===void 0?void 0:i.margin)!==null&&r!==void 0?r:an,v=e+h,g=t.labelBackgroundColor?(o=t.labelBackgroundPadding)!==null&&o!==void 0?o:yr:0,m=u/2,p=c/2,y=m+g,x=p+g,S=f/2,_=0,T=0;switch((s=t.labelPosition)!==null&&s!==void 0?s:"right"){case"left":_=-(v+m);break;case"above":T=-(v+S);break;case"below":T=v+S;break;case"over":break;default:_=v+m}var C=(l=t.labelAngle)!==null&&l!==void 0?l:0,D=ja({x:_,y:T},C),P=D.x,k=D.y,I=Math.abs(Math.cos(C)),L=Math.abs(Math.sin(C)),G=I*y+L*x,A=L*y+I*x;return{minX:P-G,maxX:P+G,minY:k-A,maxY:k+A}}},{key:"computeDisplayedNodeLabels",value:function(){var t=this.internals.getCameraState(),e=this.internals.getDimensions(),r=e.width,i=e.height,o=this.internals.viewportToFramedGraph({x:-un,y:-cn}),s=this.internals.viewportToFramedGraph({x:r+un,y:-cn}),l=this.internals.viewportToFramedGraph({x:-un,y:i+cn}),d=this.internals.viewportToFramedGraph({x:r+un,y:i+cn}),u=Math.min(o.x,s.x,l.x,d.x),c=Math.max(o.x,s.x,l.x,d.x),f=Math.min(o.y,s.y,l.y,d.y),h=Math.max(o.y,s.y,l.y,d.y),v=yt({x:.5,y:.5,ratio:1,angle:0},{width:r,height:i},this.internals.getGraphDimensions(),this.internals.getStagePadding()),g=function(W){var H=Kt(v,W);return{x:(1+H.x)*r/2,y:(1-H.y)*i/2}},m=g({x:u,y:f}),p=g({x:c,y:f}),y=g({x:u,y:h}),x=g({x:c,y:h}),S={x1:Math.min(m.x,p.x,y.x,x.x),y1:Math.min(m.y,p.y,y.y,x.y),x2:Math.max(m.x,p.x,y.x,x.x),y2:Math.max(m.y,p.y,y.y,x.y)},_=this.internals,T=_.settings,C=_.nodeDataCache,D=_.nodesWithForcedLabels,P=this.labelGrid.getLabelsToDisplay(t.ratio,T.labelDensity,S);sr(P,D);for(var k=0,I=P.length;k<I;k++){var L=P[k],G=C[L];if(!this.displayedNodeLabels.has(L)&&!(G.visibility==="hidden"||G.labelVisibility==="hidden")&&G.label&&!(G.x<u||G.x>c||G.y<f||G.y>h)){var A=this.internals.framedGraphToViewport(G),R=A.x,z=A.y,B=Math.max(this.internals.scaleSize(G.size),T.minNodeSize);!xt(G)&&B<T.labelRenderedSizeThreshold||R<-un-B||R>r+un+B||z<-cn-B||z>i+cn+B||this.displayedNodeLabels.add(L)}}}},{key:"buildFramePassPoints",value:function(){var t=this.internals,e=t.nodeDataCache,r=t.nodeDataTexture;if(!r)return{data:this.framePassPoints,count:0};var i=this.displayedNodeLabels.size*3;this.framePassPoints.length<i&&(this.framePassPoints=new Float32Array(i));var o=this.framePassPoints,s=0,l=V(this.displayedNodeLabels),d;try{for(l.s();!(d=l.n()).done;){var u,c,f=d.value,h=e[f];if(h){var v=r.getIndex(f);v<0||(o[s*3]=v,o[s*3+1]=(u=nn[h.labelPosition||st.labelPosition])!==null&&u!==void 0?u:0,o[s*3+2]=(c=h.labelAngle)!==null&&c!==void 0?c:0,s++)}}}catch(g){l.e(g)}finally{l.f()}return{data:o,count:s}}},{key:"renderWebGLLabels",value:function(t,e){var r=this.internals,i=r.nodeDataCache,o=r.labelProgram,s=r.primitives,l=r.nodeDataTexture,d=[],u=V(this.displayedNodeLabels),c;try{for(u.s();!(c=u.n()).done;){var f=c.value;if(!this.renderedNodeLabels.has(f)){var h=i[f];e&&h.labelDepth!==e||(this.renderedNodeLabels.add(f),d.push(f))}}}catch(le){u.e(le)}finally{u.f()}if(d.length!==0){if(this.labelsDirty||this.nodeLabelsBufferDepth!==e){var v,g,m;this.nodeLabelsBufferDepth=e;for(var p=0,y=0,x=d.length;y<x;y++){var S=i[d[y]];p+=S.label.length}o.reallocate(p);for(var _=14,T=(v=s==null||(g=s.nodes)===null||g===void 0||(g=g.label)===null||g===void 0?void 0:g.margin)!==null&&v!==void 0?v:an,C=st.labelPosition,D=(s==null||(m=s.nodes)===null||m===void 0||(m=m.label)===null||m===void 0||(m=m.font)===null||m===void 0?void 0:m.family)||"sans-serif",P=new Map,k=0,I=0,L=d.length;I<L;I++){var G,A,R,z,B=d[I],M=i[B],W=M.labelFont||D,H=P.get(W);if(H===void 0){var Y=pa(W),ee=Y.family,he=Y.weight,J=Y.style;H=o.registerFont(ee,he,J),P.set(W,H)}var ue={text:M.label,x:M.x,y:M.y,size:(G=M.labelSize)!==null&&G!==void 0?G:_,color:M.labelColor,nodeSize:M.size,margin:T,position:(A=M.labelPosition)!==null&&A!==void 0?A:C,hidden:!1,forceLabel:xt(M),type:"default",zIndex:(R=M.zIndex)!==null&&R!==void 0?R:0,parentType:"node",parentKey:B,fontKey:H,labelAngle:(z=M.labelAngle)!==null&&z!==void 0?z:0,nodeIndex:l.getIndex(B)},Re=o.processLabel(B,k,ue);k+=Re}o.invalidateBuffers()}o.render(t)}}},{key:"renderBackdrops",value:function(t,e){var r=this.internals,i=r.backdropProgram,o=r.nodeDataCache,s=r.nodesWithBackdrop,l=r.attachmentManager,d=r.pixelRatio,u=r.nodeDataTexture,c=[],f=V(s),h;try{for(f.s();!(h=f.n()).done;){var v,g=h.value,m=o[g];if(!(!m||m.visibility==="hidden")&&!(e&&m.depth!==e)){var p=(v=u?.getIndex(g))!==null&&v!==void 0?v:-1;p<0||c.push({key:g,nodeIndex:p})}}}catch(K){f.e(K)}finally{f.f()}if(c.length!==0){i.reallocate(c.length);for(var y=0;y<c.length;y++){var x,S,_,T,C,D,P,k,I=c[y],L=I.key,G=I.nodeIndex,A=o[L],R=this.displayedNodeLabels.has(L),z=R?this.measureNodeLabel(A):{width:0,height:0,textHeight:0},B=z.textHeight,M=z.width,W=z.height,H=0,Y=0;if(R&&A.labelAttachment&&l){var ee=l.getEntry(L,A.labelAttachment);if(ee){var he=A.labelAttachmentPlacement||"below";if(he==="below"||he==="above"){var J=ee.height/d;W+=J+St,M=Math.max(M,ee.width/d),Y=he==="below"?(J+St)/2:-(J+St)/2}else{var ue=ee.width/d;M+=ue+St,W=Math.max(W,ee.height/d),H=he==="right"?(ue+St)/2:-(ue+St)/2}}}var Re=A.backdropColor?bt(A.backdropColor):[255,255,255,255],le=A.backdropShadowColor?bt(A.backdropShadowColor):[0,0,0,128],Ne=Re.map(function(K){return K/255}),b=le.map(function(K){return K/255}),We=(x=A.backdropShadowBlur)!==null&&x!==void 0?x:12,Oe=(S=A.backdropPadding)!==null&&S!==void 0?S:6,N=A.backdropBorderColor?bt(A.backdropBorderColor):[0,0,0,0],ae=N.map(function(K){return K/255}),fe=(_=A.backdropBorderWidth)!==null&&_!==void 0?_:0,pe=(T=A.backdropCornerRadius)!==null&&T!==void 0?T:0,oe=(C=A.backdropLabelPadding)!==null&&C!==void 0?C:-1,F=oe<0?Oe:oe,ne=(D=Ch[(P=A.backdropArea)!==null&&P!==void 0?P:"both"])!==null&&D!==void 0?D:0,Z={key:L,nodeIndex:G,label:A.label,labelWidth:M,labelHeight:W,textHeight:B,type:"default",position:A.labelPosition||st.labelPosition,labelAngle:(k=A.labelAngle)!==null&&k!==void 0?k:0,backdropColor:Ne,backdropShadowColor:b,backdropShadowBlur:We,backdropPadding:Oe,backdropBorderColor:ae,backdropBorderWidth:fe,backdropCornerRadius:pe,backdropLabelPadding:F,backdropArea:ne,labelBoxOffset:[H,Y]};i.processBackdrop(y,Z)}i.invalidateBuffers(),i.render(t)}}},{key:"renderLabelBackgrounds",value:function(t,e){var r=this.internals,i=r.labelBackgroundProgram,o=r.nodeDataCache,s=r.nodeDataTexture,l=$e.nodeLabel.writesPickingThisFrame(this.internals),d=[],u=V(this.displayedNodeLabels),c;try{for(u.s();!(c=u.n()).done;){var f=c.value,h=o[f];!h||h.visibility==="hidden"||e&&h.labelDepth!==e||!l&&!h.labelBackgroundColor||d.push(f)}}catch(G){u.e(G)}finally{u.f()}if(d.length!==0){i.reallocate(d.length);for(var v=0;v<d.length;v++){var g,m,p,y,x=d[v],S=o[x],_=(g=s?.getIndex(x))!==null&&g!==void 0?g:-1;if(!(_<0)){var T=this.measureNodeLabel(S),C=T.width,D=T.height,P=T.textHeight,k=Et(this.internals.pickingState,"nodeLabel",x)||Et(this.internals.pickingState,"node",x),I=S.labelBackgroundColor?et(S.labelBackgroundColor):et("transparent"),L={nodeIndex:_,id:Zt(k),color:I,labelWidth:C,labelHeight:D,textHeight:P,positionMode:(m=nn[S.labelPosition||st.labelPosition])!==null&&m!==void 0?m:0,labelAngle:(p=S.labelAngle)!==null&&p!==void 0?p:0,padding:(y=S.labelBackgroundPadding)!==null&&y!==void 0?y:yr};i.processLabelBackground(v,L)}}i.invalidateBuffers(),i.render(t)}}},{key:"cacheAttachments",value:function(t){var e=this.internals,r=e.attachmentManager,i=e.pixelRatio,o=e.nodeDataCache,s=e.nodesWithBackdrop,l=e.graph;if(r){var d=V(s),u;try{for(d.s();!(u=d.n()).done;){var c=u.value;if(this.displayedNodeLabels.has(c)){var f=o[c];if(!(!f||f.visibility==="hidden")&&!(t&&f.depth!==t)&&f.labelAttachment){var h=l.getNodeAttributes(c),v=this.measureNodeLabel(f),g=v.width,m=v.height,p={node:c,attributes:h,pixelRatio:i,labelWidth:g,labelHeight:m};r.renderAttachment(c,f.labelAttachment,p)}}}}catch(y){d.e(y)}finally{d.f()}r.regenerateAtlas()}}},{key:"renderAttachments",value:function(t,e){var r=this.internals,i=r.attachmentManager,o=r.attachmentProgram,s=r.nodeDataCache,l=r.nodesWithBackdrop,d=r.pixelRatio,u=r.nodeDataTexture;if(!(!i||!o)){var c=0;o.reallocateAttachments(l.size);var f=V(l),h;try{for(f.s();!(h=f.n()).done;){var v,g,m,p,y=h.value;if(this.displayedNodeLabels.has(y)){var x=s[y];if(!(!x||x.visibility==="hidden")&&!(e&&x.labelDepth!==e)&&x.labelAttachment){var S=i.getEntry(y,x.labelAttachment);if(S){var _=(v=u?.getIndex(y))!==null&&v!==void 0?v:-1;if(!(_<0)){var T=this.measureNodeLabel(x),C=T.width,D=T.height,P=T.textHeight,k=(g=No[x.labelAttachmentPlacement||"below"])!==null&&g!==void 0?g:0;o.processAttachment(c,{nodeIndex:_,atlasX:S.x,atlasY:S.y,atlasW:S.width,atlasH:S.height,attachWidth:S.width/d,attachHeight:S.height/d,positionMode:(m=nn[x.labelPosition||st.labelPosition])!==null&&m!==void 0?m:0,attachmentPlacement:k,labelWidth:C,labelHeight:D,textHeight:P,labelAngle:(p=x.labelAngle)!==null&&p!==void 0?p:0}),c++}}}}}}catch(I){f.e(I)}finally{f.f()}c!==0&&(o.reallocateAttachments(c),i.bindTexture(Pn),o.invalidateBuffers(),o.render(t))}}},{key:"computeDisplayedEdgeLabels",value:function(){var t=this.internals,e=t.graph,r=t.stateManager,i=t.settings,o=t.edgesWithForcedLabels,s=r.getHighlightedNodes(),l=i.edgeLabelAnchors==="allNodes"?new Set(this.edgeAnchorGrid.getLabelsToDisplay(this.internals.getCameraState().ratio,i.labelDensity)):this.displayedNodeLabels,d=r.hovered,u=Rh({graph:e,hoveredNode:d?.kind==="node"?d.key:null,displayedNodeLabels:l,highlightedNodes:s});sr(u,o),this.edgeLabelCandidates=u,this.displayedEdgeLabels=new Set}},{key:"filterEdgeLabelsForDepth",value:function(t){for(var e=this.internals,r=e.graph,i=e.nodeDataCache,o=e.edgeData,s=e.edgeDataTexture,l=[],d=new Set,u=0,c=this.edgeLabelCandidates.length;u<c;u++){var f,h=this.edgeLabelCandidates[u];if(!d.has(h)){d.add(h);var v=r.extremities(h),g=i[v[0]],m=i[v[1]],p=o[(f=s?.getIndex(h))!==null&&f!==void 0?f:-1];!p||!g||!m||p.visibility==="hidden"||p.labelVisibility==="hidden"||g.visibility==="hidden"||m.visibility==="hidden"||t&&p.labelDepth!==t||p.label&&l.push(h)}}return l}},{key:"renderEdgeLabels",value:function(t,e){var r=this.internals,i=r.graph,o=r.nodeDataCache,s=r.edgeData,l=r.primitives,d=r.edgeLabelProgram,u=r.nodeDataTexture,c=r.edgeDataTexture;if(d){var f=this.filterEdgeLabelsForDepth(e),h=V(f),v;try{for(h.s();!(v=h.n()).done;){var g=v.value;this.displayedEdgeLabels.add(g)}}catch(Re){h.e(Re)}finally{h.f()}if(f.length!==0){if(this.labelsDirty||this.edgeLabelsBufferDepth!==e){var m,p;this.edgeLabelsBufferDepth=e;var y=0,x=V(f),S;try{for(x.s();!(S=x.n()).done;){var _=S.value;y+=s[c.getIndex(_)].label.length}}catch(Re){x.e(Re)}finally{x.f()}d.reallocate(y);var T=(m=l==null||(p=l.edges)===null||p===void 0||(p=p.label)===null||p===void 0?void 0:p.margin)!==null&&m!==void 0?m:5,C="over",D=0,P=V(f),k;try{for(P.s();!(k=P.n()).done;){var I,L,G,A=k.value,R=i.extremities(A),z=R[0],B=R[1],M=o[z],W=o[B],H=c.getIndex(A),Y=s[H],ee=u.getIndex(z),he=u.getIndex(B),J={text:Y.label,x:(M.x+W.x)/2,y:(M.y+W.y)/2,size:(I=Y.labelSize)!==null&&I!==void 0?I:da,color:Y.labelColor,nodeSize:0,nodeIndex:-1,margin:T,position:(L=Y.labelPosition)!==null&&L!==void 0?L:C,hidden:!1,forceLabel:xt(Y),type:"default",zIndex:(G=Y.zIndex)!==null&&G!==void 0?G:0,parentType:"edge",parentKey:A,fontKey:"",labelAngle:0,sourceX:M.x,sourceY:M.y,targetX:W.x,targetY:W.y,sourceSize:M.size,targetSize:W.size,sourceShape:M.shape||"circle",targetShape:W.shape||"circle",edgeSize:Y.size,offset:0,edgeAttributes:Y,sourceNodeIndex:ee,targetNodeIndex:he,edgeIndex:H},ue=d.processEdgeLabel(A,D,J);D+=ue}}catch(Re){P.e(Re)}finally{P.f()}d.invalidateBuffers()}d.render(t)}}}},{key:"renderEdgeLabelBackgrounds",value:function(t,e){var r,i,o=this.internals,s=o.edgeLabelBackgroundProgram,l=o.edgeLabelProgram,d=o.edgeData,u=o.primitives,c=o.edgeDataTexture;if(!(!c||!l||!s)){var f=$e.edgeLabel.writesPickingThisFrame(this.internals),h=(r=u==null||(i=u.edges)===null||i===void 0||(i=i.label)===null||i===void 0?void 0:i.margin)!==null&&r!==void 0?r:5,v="over",g=this.filterEdgeLabelsForDepth(e),m=[],p=V(g),y;try{for(p.s();!(y=p.n()).done;){var x=y.value;!f&&!d[c.getIndex(x)].labelBackgroundColor||m.push(x)}}catch(W){p.e(W)}finally{p.f()}if(m.length!==0){s.reallocate(m.length);for(var S=0;S<m.length;S++){var _,T,C,D,P=m[S],k=c.getIndex(P),I=d[k],L=I.label,G=l.measureLabelAtlasWidth(L),A=(_=I.labelPosition)!==null&&_!==void 0?_:v,R=typeof A=="string"&&(T=kh[A])!==null&&T!==void 0?T:0,z=Et(this.internals.pickingState,"edgeLabel",P)||Et(this.internals.pickingState,"edge",P),B=I.labelBackgroundColor?et(I.labelBackgroundColor):et("transparent"),M={edgeIndex:k,baseFontSize:(C=I.labelSize)!==null&&C!==void 0?C:da,totalTextWidth:G,positionMode:R,margin:h,padding:(D=I.labelBackgroundPadding)!==null&&D!==void 0?D:Lh,color:B,id:Zt(z),edgeAttributes:I};s.processEdgeLabelBackground(S,P,M)}s.invalidateBuffers(),s.render(t)}}}}])})(),Fh=(function(){function a(n,t,e,r){ye(this,a),E(this,"nodeStates",new Map),E(this,"edgeStates",new Map),E(this,"hovered",null),E(this,"dirtyNodes",new Set),E(this,"dirtyEdges",new Set),E(this,"graphStateChanged",!1),E(this,"graphStateFlagsDirty",!1),E(this,"nodeFlagCounts",{isHovered:0,isHighlighted:0,isDragged:0}),E(this,"hoveredEdgesCount",0),this.scheduleRefresh=n,this.customNodeStateDefaults=t,this.customEdgeStateDefaults=e,this.customGraphStateDefaults=r,this.graphState=ar(r),this.defaultNodeState=Object.freeze(tr(t)),this.defaultEdgeState=Object.freeze(nr(e))}return be(a,[{key:"getNodeState",value:function(t){t=""+t;var e=this.nodeStates.get(t);return e||(e=tr(this.customNodeStateDefaults),this.nodeStates.set(t,e)),e}},{key:"getEdgeState",value:function(t){t=""+t;var e=this.edgeStates.get(t);return e||(e=nr(this.customEdgeStateDefaults),this.edgeStates.set(t,e)),e}},{key:"peekNodeState",value:function(t){var e;return this.nodeStates.size===0?this.defaultNodeState:(e=this.nodeStates.get(""+t))!==null&&e!==void 0?e:this.defaultNodeState}},{key:"peekEdgeState",value:function(t){var e;return this.edgeStates.size===0?this.defaultEdgeState:(e=this.edgeStates.get(""+t))!==null&&e!==void 0?e:this.defaultEdgeState}},{key:"getGraphState",value:function(){return this.flushGraphStateFlags(),this.graphState}},{key:"getHighlightedNodes",value:function(){var t=new Set,e=V(this.nodeStates),r;try{for(e.s();!(r=e.n()).done;){var i=Se(r.value,2),o=i[0],s=i[1];s.isHighlighted&&t.add(o)}}catch(l){e.e(l)}finally{e.f()}return t}},{key:"setNodeState",value:function(t,e){t=""+t;var r=this.peekNodeState(t);if(Jt(r,e)){var i=q(q({},r),e);this.storeNodeState(t,r,i),this.dirtyNodes.add(t),this.updateHoveredNodeTracking(t,r,i),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}}},{key:"setEdgeState",value:function(t,e){t=""+t;var r=this.peekEdgeState(t);if(Jt(r,e)){var i=q(q({},r),e);this.storeEdgeState(t,r,i),this.dirtyEdges.add(t),this.updateHoveredEdgeTracking(t,r,i),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}}},{key:"setParallelState",value:function(t,e,r){var i=this.peekEdgeState(t);i.parallelIndex===e&&i.parallelCount===r||this.edgeStates.set(""+t,q(q({},i),{},{parallelIndex:e,parallelCount:r}))}},{key:"setGraphState",value:function(t){if(Jt(this.graphState,t)){var e=q(q({},this.graphState),t);e.isIdle=!e.isPanning&&!e.isZooming&&!e.isDragging,this.graphState=e,this.graphStateChanged=!0,this.scheduleRefresh()}}},{key:"setNodesState",value:function(t,e){var r=!1,i=V(t),o;try{for(i.s();!(o=i.n()).done;){var s=o.value;s=""+s;var l=this.peekNodeState(s);if(Jt(l,e)){var d=q(q({},l),e);this.storeNodeState(s,l,d),this.dirtyNodes.add(s),this.updateHoveredNodeTracking(s,l,d),r=!0}}}catch(u){i.e(u)}finally{i.f()}r&&(this.graphStateFlagsDirty=!0,this.scheduleRefresh())}},{key:"setEdgesState",value:function(t,e){var r=!1,i=V(t),o;try{for(i.s();!(o=i.n()).done;){var s=o.value;s=""+s;var l=this.peekEdgeState(s);if(Jt(l,e)){var d=q(q({},l),e);this.storeEdgeState(s,l,d),this.dirtyEdges.add(s),this.updateHoveredEdgeTracking(s,l,d),r=!0}}}catch(u){i.e(u)}finally{i.f()}r&&(this.graphStateFlagsDirty=!0,this.scheduleRefresh())}},{key:"markNodesDirty",value:function(t){var e=V(t),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;this.dirtyNodes.add(i)}}catch(o){e.e(o)}finally{e.f()}this.scheduleRefresh()}},{key:"removeNode",value:function(t){this.storeNodeState(t,this.peekNodeState(t),this.defaultNodeState),this.nodeStates.delete(t),this.dirtyNodes.delete(t),this.clearHoveredFor("node",t),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}},{key:"removeEdge",value:function(t){this.storeEdgeState(t,this.peekEdgeState(t),this.defaultEdgeState),this.edgeStates.delete(t),this.dirtyEdges.delete(t),this.clearHoveredFor("edge",t),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}},{key:"pruneNodes",value:function(t){var e=V(this.nodeStates.keys()),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;t(i)||this.removeNode(i)}}catch(o){e.e(o)}finally{e.f()}}},{key:"pruneEdges",value:function(t){var e=V(this.edgeStates.keys()),r;try{for(e.s();!(r=e.n()).done;){var i=r.value;t(i)||this.removeEdge(i)}}catch(o){e.e(o)}finally{e.f()}}},{key:"resetParallelStates",value:function(){var t=V(this.edgeStates.keys()),e;try{for(t.s();!(e=t.n()).done;){var r=e.value;this.setParallelState(r,0,1)}}catch(i){t.e(i)}finally{t.f()}}},{key:"clearNodes",value:function(){this.nodeStates.clear(),this.nodeFlagCounts={isHovered:0,isHighlighted:0,isDragged:0},this.dirtyNodes.clear(),this.clearHoveredForKinds(kr("node")),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}},{key:"clearEdges",value:function(){this.edgeStates.clear(),this.hoveredEdgesCount=0,this.dirtyEdges.clear(),this.clearHoveredForKinds(kr("edge")),this.graphStateFlagsDirty=!0,this.scheduleRefresh()}},{key:"resetGraphState",value:function(){this.graphState=ar(this.customGraphStateDefaults),this.graphStateChanged=!1,this.graphStateFlagsDirty=!1}},{key:"clearDirtyTracking",value:function(){this.dirtyNodes.clear(),this.dirtyEdges.clear(),this.graphStateChanged=!1}},{key:"setHovered",value:function(t){this.hovered=t}},{key:"clearHoveredFor",value:function(t,e){this.hovered&&this.hovered.key===e&&kr(t).includes(this.hovered.kind)&&(this.hovered=null)}},{key:"clearHoveredForKinds",value:function(t){this.hovered&&t.includes(this.hovered.kind)&&(this.hovered=null)}},{key:"updateGraphStateFromNodes",value:function(){var t,e=this.nodeFlagCounts.isHovered>0,r=this.nodeFlagCounts.isHighlighted>0,i=this.nodeFlagCounts.isDragged>0;!e&&((t=this.hovered)===null||t===void 0?void 0:t.kind)==="edge"&&(e=!0);var o=!this.graphState.isPanning&&!this.graphState.isZooming&&!i;(this.graphState.hasHovered!==e||this.graphState.hasHighlighted!==r||this.graphState.isDragging!==i||this.graphState.isIdle!==o)&&(this.graphStateChanged=!0),this.graphState=q(q({},this.graphState),{},{hasHovered:e,hasHighlighted:r,isDragging:i,isIdle:o})}},{key:"updateGraphStateFromEdges",value:function(){var t,e=((t=this.hovered)===null||t===void 0?void 0:t.kind)==="node"||this.hoveredEdgesCount>0;this.graphState.hasHovered!==e&&(this.graphStateChanged=!0),this.graphState=q(q({},this.graphState),{},{hasHovered:e})}},{key:"flushGraphStateFlags",value:function(){this.graphStateFlagsDirty&&(this.updateGraphStateFromNodes(),this.updateGraphStateFromEdges(),this.graphStateFlagsDirty=!1)}},{key:"storeNodeState",value:function(t,e,r){var i=this.nodeFlagCounts;!!e.isHovered!=!!r.isHovered&&(i.isHovered+=r.isHovered?1:-1),!!e.isHighlighted!=!!r.isHighlighted&&(i.isHighlighted+=r.isHighlighted?1:-1),!!e.isDragged!=!!r.isDragged&&(i.isDragged+=r.isDragged?1:-1),r!==this.defaultNodeState&&this.nodeStates.set(t,r)}},{key:"storeEdgeState",value:function(t,e,r){!!e.isHovered!=!!r.isHovered&&(this.hoveredEdgesCount+=r.isHovered?1:-1),r!==this.defaultEdgeState&&this.edgeStates.set(t,r)}},{key:"updateHoveredNodeTracking",value:function(t,e,r){var i;if(e.isHovered!==r.isHovered)if(r.isHovered){var o;if(((o=this.hovered)===null||o===void 0?void 0:o.kind)==="node"&&this.hovered.key!==t){var s=this.hovered.key,l=this.peekNodeState(s);this.storeNodeState(s,l,q(q({},l),{},{isHovered:!1})),this.dirtyNodes.add(s)}this.hovered={kind:"node",key:t}}else((i=this.hovered)===null||i===void 0?void 0:i.kind)==="node"&&this.hovered.key===t&&(this.hovered=null)}},{key:"updateHoveredEdgeTracking",value:function(t,e,r){var i;if(e.isHovered!==r.isHovered)if(r.isHovered){var o;if(((o=this.hovered)===null||o===void 0?void 0:o.kind)==="edge"&&this.hovered.key!==t){var s=this.hovered.key,l=this.peekEdgeState(s);this.storeEdgeState(s,l,q(q({},l),{},{isHovered:!1})),this.dirtyEdges.add(s)}this.hovered={kind:"edge",key:t}}else((i=this.hovered)===null||i===void 0?void 0:i.kind)==="edge"&&this.hovered.key===t&&(this.hovered=null)}}])})(),_s=1,Ts=2,Ss=3,Es=4;function Ih(a,n,t,e){for(var r=e[a[n]].zIndex,i=n+1;i<t&&e[a[i]].zIndex===r;)i++;if(i!==t){var o=Array.from(a.subarray(n,t)).sort(function(s,l){return e[s].zIndex-e[l].zIndex});a.set(o,n)}}var Nh=(function(a){function n(t,e){var r,i,o,s=arguments.length>2&&arguments[2]!==void 0?arguments[2]:{};ye(this,n),o=Fe(this,n),E(o,"nodeReducer",null),E(o,"edgeReducer",null),E(o,"stageCanvas",null),E(o,"mouseLayer",null),E(o,"gestureHint",null),E(o,"extraElements",{}),E(o,"webGLContext",null),E(o,"pickingFrameBuffer",null),E(o,"pickingTexture",null),E(o,"pickingDepthBuffer",null),E(o,"activeListeners",{}),E(o,"nodeVariableEntries",[]),E(o,"edgeVariableEntries",[]),E(o,"edgePathsByName",new Map),E(o,"nodeProgramIndex",{}),E(o,"nodeGraphCoords",{}),E(o,"nodeExtent",{x:[0,1],y:[0,1]}),E(o,"matrix",Je()),E(o,"invMatrix",Je()),E(o,"correctionRatio",1),E(o,"frameId",0),E(o,"customBBox",null),E(o,"gpuTimerExt",void 0),E(o,"activeGpuTimerQuery",null),E(o,"pendingGpuTimerQueries",[]),E(o,"normalizationFunction",ha({x:[0,1],y:[0,1]})),E(o,"graphToViewportRatio",1),E(o,"pickingState",sh({node:function(R){var z;return(z=o.nodeProgramIndex[R])!==null&&z!==void 0?z:-1},edge:function(R){var z,B,M;return(z=o.edgePositions[(B=(M=o.internals.edgeDataTexture)===null||M===void 0?void 0:M.getIndex(R))!==null&&B!==void 0?B:-1])!==null&&z!==void 0?z:-1}})),E(o,"prevNodeVisibilities",{}),E(o,"width",0),E(o,"height",0),E(o,"autoRescaleFrozen",!1),E(o,"resolvedStageStyle",{}),E(o,"renderFrame",null),E(o,"contextLost",!1),E(o,"pendingProcess","full"),E(o,"needToRefreshState",!1),E(o,"checkEdgesEventsFrame",null),E(o,"edgeStyleAnalysis",la(void 0)),E(o,"depthLayers",re(ra)),E(o,"customLayerPrograms",new Map),E(o,"nodeShapeSlug",null),E(o,"sdfAtlas",null),E(o,"depthRanges",{nodes:{},edges:{}}),E(o,"depthLayerIndex",new Map),E(o,"edgeIsParallel",[]),E(o,"edgeDepths",[]),E(o,"edgePositions",[]),E(o,"nodeDataByRow",[]);var l=s.primitives,d=s.styles,u=s.settings,c=u===void 0?{}:u,f=s.nodeReducer,h=s.edgeReducer,v=s.customNodeState,g=s.customEdgeState,m=s.customGraphState;o.stateManager=new Fh(function(){return o.scheduleStateRefresh()},v,g,m);var p=l??lo;o.nodeReducer=f??null,o.edgeReducer=h??null;var y=vo(c);o.depthLayers=(r=p.depthLayers)!==null&&r!==void 0?r:re(ra),ga(y);var x=o.installStyles(d,y);if(po(t),!(e instanceof HTMLElement))throw new Error("Sigma: container should be an html element.");o.container=e,o.edgeGroups=new oh(t,function(A,R){A.forEach(function(z,B){return o.stateManager.setParallelState(z,B,R)})});var S=new ih(t,o.viewportToGraph.bind(o),o.setNodesState.bind(o),function(A,R){return o.emit(A,R)});o.nodeBuckets=new is(o.depthLayers),o.depthLayers.forEach(function(A,R){return o.depthLayerIndex.set(A,R)}),o.initWebGLContext(),o.mouseLayer=en("div",{position:"absolute",touchAction:"none",userSelect:"none"},{class:"sigma-mouse"}),o.container.appendChild(o.mouseLayer),o.refreshStageStyle();var _=new os(o.webGLContext),T=new Rr(o.webGLContext,{channels:1}),C=new ss(o.webGLContext),D=new Rr(o.webGLContext,{channels:4}),P=o.webGLContext,k=new Dh({gl:P,getFrameBuffer:function(){return o.pickingFrameBuffer},getPixelRatio:function(){return o.internals.pixelRatio},getDownSizingRatio:function(){return o.internals.settings.pickingDownSizingRatio},isRenderPending:function(){return o.renderFrame!==null},onIndex:function(R,z){return Rs(o.internals,gs(o.pickingState,R),z)}}),I=o.initPrograms(p,y),L=p==null||(i=p.nodes)===null||i===void 0?void 0:i.labelAttachments,G=null;return L&&Object.keys(L).length>0&&(G=new rs(P,L,function(){return o.scheduleRender()})),o.internals=q(q({nodeDataCache:{},edgeData:[],nodesWithForcedLabels:new Set,nodesWithBackdrop:new Set,edgesWithForcedLabels:new Set,settings:y,primitives:p,pixelRatio:wn(),graph:t,stateManager:o.stateManager,dragManager:S,hoverResolver:k,nodeStyleAnalysis:x,pickingState:o.pickingState},I),{},{attachmentManager:G,nodeDataTexture:_,nodeFrameTexture:T,edgeDataTexture:C,edgeFrameTexture:D,getDimensions:function(){return o.getDimensions()},getGraphDimensions:function(){return o.getGraphDimensions()},getStagePadding:function(){return o.getStagePadding()},getCameraState:function(){return o.camera.getState()},getHitAtPosition:function(R){return o.getHitAtPosition(R)},setNodeState:function(R,z){return o.setNodeState(R,z)},setEdgeState:function(R,z){return o.setEdgeState(R,z)},updateContainerCursor:function(){return o.updateContainerCursor()},scheduleRender:function(){return o.scheduleRender()},viewportToFramedGraph:function(R){return o.viewportToFramedGraph(R)},viewportToGraph:function(R){return o.viewportToGraph(R)},framedGraphToViewport:function(R){return o.framedGraphToViewport(R)},scaleSize:function(R){return o.scaleSize(R)},emit:function(R,z){return o.emit(R,z)}}),o.labelRenderer=new Ph(o.internals),o.resize(),o.initializeWebGLLabels(),o.camera=new us,o.bindCameraHandlers(),o.mouseCaptor=new th(o.mouseLayer,o),o.mouseCaptor.setSettings(o.internals.settings),o.touchCaptor=new rh(o.mouseLayer,o),o.touchCaptor.setSettings(o.internals.settings),o.bindEventHandlers(),o.bindGraphHandlers(),o.handleSettingsUpdate(),o.refresh(),o}return Ie(n,a),be(n,[{key:"initializeWebGLLabels",value:function(){this.sdfAtlas=new Nt,this.sdfAtlas.registerFont({family:"sans-serif",weight:"normal",style:"normal"})}},{key:"resetWebGLTexture",value:function(){var e=this.webGLContext;if(!this.pickingFrameBuffer)return this;var r=Math.ceil(this.width*this.internals.pixelRatio/this.internals.settings.pickingDownSizingRatio),i=Math.ceil(this.height*this.internals.pixelRatio/this.internals.settings.pickingDownSizingRatio);e.bindFramebuffer(e.FRAMEBUFFER,this.pickingFrameBuffer),this.pickingTexture&&e.deleteTexture(this.pickingTexture);var o=e.createTexture();o&&(e.bindTexture(e.TEXTURE_2D,o),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,r,i,0,e.RGBA,e.UNSIGNED_BYTE,null),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,o,0),this.pickingTexture=o),this.pickingDepthBuffer&&e.deleteRenderbuffer(this.pickingDepthBuffer);var s=e.createRenderbuffer();return s&&(e.bindRenderbuffer(e.RENDERBUFFER,s),e.renderbufferStorage(e.RENDERBUFFER,e.DEPTH_COMPONENT16,r,i),e.framebufferRenderbuffer(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.RENDERBUFFER,s),this.pickingDepthBuffer=s),e.bindFramebuffer(e.FRAMEBUFFER,null),this}},{key:"bindCameraHandlers",value:function(){var e=this;return this.activeListeners.camera=function(){e.refreshMatrices(),e.labelRenderer.labelsDirty=!0,e.scheduleRender()},this.activeListeners.cameraAnimationStart=function(r){var i=r.from,o=r.to;i.ratio!==o.ratio&&e.stateManager.setGraphState({isZooming:!0})},this.activeListeners.cameraAnimationEnd=function(){e.stateManager.setGraphState({isZooming:!1})},this.camera.on("updated",this.activeListeners.camera),this.camera.on("animationStart",this.activeListeners.cameraAnimationStart),this.camera.on("animationEnd",this.activeListeners.cameraAnimationEnd),this}},{key:"unbindCameraHandlers",value:function(){return this.camera.removeListener("updated",this.activeListeners.camera),this.camera.removeListener("animationStart",this.activeListeners.cameraAnimationStart),this.camera.removeListener("animationEnd",this.activeListeners.cameraAnimationEnd),this}},{key:"getHitAtPosition",value:function(e){if(this.contextLost)return null;var r=this.webGLContext;r.bindFramebuffer(r.FRAMEBUFFER,this.pickingFrameBuffer);var i=Li(r,this.pickingFrameBuffer,e.x,e.y,this.internals.pixelRatio,this.internals.settings.pickingDownSizingRatio),o=Ya.apply(void 0,re(i));return gs(this.pickingState,o)}},{key:"bindEventHandlers",value:function(){return ph(this.internals,this.mouseCaptor,this.touchCaptor,this.activeListeners),this}},{key:"bindGraphHandlers",value:function(){var e=this;return vh({graph:this.internals.graph,edgeGroups:this.edgeGroups,updateNode:this.updateNode.bind(this),removeNode:this.removeNode.bind(this),addEdge:this.addEdge.bind(this),updateEdge:this.updateEdge.bind(this),removeEdge:this.removeEdge.bind(this),clearEdgeState:this.clearEdgeState.bind(this),clearNodeState:this.clearNodeState.bind(this),clearEdgeIndices:this.clearEdgeIndices.bind(this),clearNodeIndices:this.clearNodeIndices.bind(this),refresh:this.refresh.bind(this),moveNodes:this.moveNodes.bind(this),scheduleProcess:function(){e.pendingProcess="full",e.scheduleRender()},markNodesDirty:function(i){e.internals.nodeStyleAnalysis.dependency==="graph-state"&&e.stateManager.markNodesDirty(i)}},this.activeListeners),this}},{key:"unbindGraphHandlers",value:function(){mh(this.internals.graph,this.activeListeners)}},{key:"getNodeShapeId",value:function(e){return this.internals.nodeShapeMap&&this.internals.nodeGlobalShapeIds&&e.shape&&e.shape in this.internals.nodeShapeMap?this.internals.nodeGlobalShapeIds[this.internals.nodeShapeMap[e.shape]]:kn(e.shape||"circle")}},{key:"processNodes",value:function(){var e=this,r=this.internals.graph,i=this.internals.settings,o=this.getDimensions(),s=i.autoRescale,l=i.autoRescaleContent,d=this.nodeExtent;if(s===!1){var u=o.width,c=o.height;d={x:[-u/2,u/2],y:[-c/2,c/2]}}else(s!=="once"||!this.autoRescaleFrozen)&&(d=this.computeNodeExtent(),l!=="positions"&&!this.customBBox&&(d=_h({extent:d,coords:this.nodeGraphCoords,nodeData:this.internals.nodeDataCache,dimensions:o,stagePadding:this.getStagePadding(),zoomToSizeRatioFunction:i.zoomToSizeRatioFunction,itemSizesReference:i.itemSizesReference,minNodeSize:i.minNodeSize,fitLabels:l==="labels",nodeLabelBox:function(Y,ee){return e.labelRenderer.nodeLabelBox(Y,ee)}})),s==="once"&&(this.autoRescaleFrozen=!0));this.nodeExtent=d,this.normalizationFunction=ha(this.customBBox||this.nodeExtent);var f=new us,h=yt(f.getState(),o,this.getGraphDimensions(),this.getStagePadding());this.labelRenderer.labelGrid.resizeAndClear(o,i.labelGridCellSize),this.labelRenderer.edgeAnchorGrid.resizeAndClear(o,i.labelGridCellSize);var v=i.renderEdgeLabels&&i.edgeLabelAnchors==="allNodes",g=!1;Ca(this.pickingState,"node");for(var m=r.nodes(),p=0,y=m.length;p<y;p++){var x=m[p],S=this.internals.nodeDataCache[x],_=this.nodeGraphCoords[x];S.x=_.x,S.y=_.y,this.normalizationFunction.applyTo(S),S.visibility!==this.prevNodeVisibilities[x]&&(g=!0),typeof S.label=="string"&&S.visibility!=="hidden"&&S.labelVisibility!=="hidden"&&this.labelRenderer.labelGrid.add(x,S.size,this.framedGraphToViewport(S,{matrix:h})),v&&S.visibility!=="hidden"&&this.labelRenderer.edgeAnchorGrid.add(x,S.size,this.framedGraphToViewport(S,{matrix:h}))}this.labelRenderer.labelGrid.organize(),this.labelRenderer.edgeAnchorGrid.organize(),this.nodeProgram.reallocate(m.length);var T=0;this.depthRanges.nodes={};var C=this.internals.nodeDataCache,D=V(this.depthLayers),P;try{for(D.s();!(P=D.n()).done;){var k=P.value,I=this.nodeBuckets.getSorted(k,function(H){return C[H].zIndex});if(I.length!==0){this.depthRanges.nodes[k]=[{offset:T,count:I.length}];var L=V(I),G;try{for(L.s();!(G=L.n()).done;){var A=G.value;this.addNodeToProgram(A,T++,ps(this.pickingState,"node",A))}}catch(H){L.e(H)}finally{L.f()}}}}catch(H){D.e(H)}finally{D.f()}this.nodeProgram.invalidateBuffers();for(var R=0,z=m.length;R<z;R++)this.prevNodeVisibilities[m[R]]=this.internals.nodeDataCache[m[R]].visibility;this.labelRenderer.processWebGLLabels(m);var B=V(this.customLayerPrograms.values()),M;try{for(B.s();!(M=B.n()).done;){var W=M.value.program;W.cacheData&&W.cacheData()}}catch(H){B.e(H)}finally{B.f()}return g}},{key:"processEdges",value:function(){var e=this.internals.edgeDataTexture,r=this.internals.edgeData,i=e.getHighWaterMark(),o=this.depthLayers.length;this.edgeProgram.reallocate(e.getCount()),Ca(this.pickingState,"edge");for(var s=new Array(o+1).fill(0),l=0;l<i;l++)r[l]&&s[this.edgeDepths[l]+1]++;for(var d=0;d<o;d++)s[d+1]+=s[d];for(var u=new Uint32Array(s[o]),c=s.slice(0,o),f=0;f<i;f++)r[f]&&(u[c[this.edgeDepths[f]]++]=f);this.depthRanges.edges={};for(var h=0;h<o;h++){var v=s[h],g=s[h+1];if(v!==g){Ih(u,v,g,r),this.depthRanges.edges[this.depthLayers[h]]=[{offset:v,count:g-v}];for(var m=v;m<g;m++){var p=u[m],y=ps(this.pickingState,"edge",e.getKeyAt(p));this.addEdgeToProgram(p,m,y)}}}this.edgeProgram.invalidateBuffers()}},{key:"updateNodeDepthRanges",value:function(e,r,i){var o=this.nodeProgramIndex[e];o!==void 0&&(ur(this.depthRanges.nodes,r,o),cr(this.depthRanges.nodes,i,o))}},{key:"updateEdgeDepthRanges",value:function(e,r,i){var o,s=(o=this.edgePositions[e])!==null&&o!==void 0?o:-1;s<0||(ur(this.depthRanges.edges,r,s),cr(this.depthRanges.edges,i,s))}},{key:"handleSettingsUpdate",value:function(){var e=this,r=this.internals.settings;return this.camera.minRatio=r.minCameraRatio,this.camera.maxRatio=r.maxCameraRatio,this.camera.enabledZooming=r.enableCameraZooming,this.camera.enabledPanning=r.enableCameraPanning,this.camera.enabledRotation=r.enableCameraRotation,r.cameraPanBoundaries?this.camera.constrainState=function(i){return e.cleanCameraState(i,r.cameraPanBoundaries&&_e(r.cameraPanBoundaries)==="object"?r.cameraPanBoundaries:{})}:this.camera.constrainState=null,this.camera.setState(this.camera.getState()),this.mouseLayer.style.touchAction=r.gestureTarget==="graph"?"none":r.gestureTarget==="shared"?"pan-x pan-y":"auto",r.gestureTarget!=="shared"&&this.gestureHint&&(this.gestureHint.kill(),this.gestureHint=null),this.mouseCaptor.setSettings(this.internals.settings),this.touchCaptor.setSettings(this.internals.settings),this}},{key:"cleanCameraState",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},i=r.tolerance,o=i===void 0?0:i,s=r.boundaries,l=q({},e),d=s||this.nodeExtent,u=Se(d.x,2),c=u[0],f=u[1],h=Se(d.y,2),v=h[0],g=h[1],m=[this.graphToViewport({x:c,y:v},{cameraState:e}),this.graphToViewport({x:f,y:v},{cameraState:e}),this.graphToViewport({x:c,y:g},{cameraState:e}),this.graphToViewport({x:f,y:g},{cameraState:e})],p=1/0,y=-1/0,x=1/0,S=-1/0;m.forEach(function(A){var R=A.x,z=A.y;p=Math.min(p,R),y=Math.max(y,R),x=Math.min(x,z),S=Math.max(S,z)});var _=y-p,T=S-x,C=this.getDimensions(),D=C.width,P=C.height,k=0,I=0;if(_>=D?y<D-o?k=y-(D-o):p>o&&(k=p-o):y>D+o?k=y-(D+o):p<-o&&(k=p+o),T>=P?S<P-o?I=S-(P-o):x>o&&(I=x-o):S>P+o?I=S-(P+o):x<-o&&(I=x+o),k||I){var L=this.viewportToFramedGraph({x:0,y:0},{cameraState:e}),G=this.viewportToFramedGraph({x:k,y:I},{cameraState:e});k=G.x-L.x,I=G.y-L.y,l.x+=k,l.y+=I}return l}},{key:"refreshMatrices",value:function(){var e=this.camera.getState(),r=this.getDimensions(),i=this.getGraphDimensions(),o=this.getStagePadding();this.matrix=yt(e,r,i,o),this.invMatrix=yt(e,r,i,o,!0),this.correctionRatio=Di(this.matrix,e,r),this.graphToViewportRatio=this.getGraphToViewportRatio()}},{key:"processData",value:function(){var e;this.emit("beforeProcess"),(e=this.internals.attachmentManager)===null||e===void 0||e.clear();var r=dh(this.pickingState),i=this.processNodes(),o=this.pickingState.keys.node.length!==r.keys.node.length;(this.pendingProcess==="full"||i||o)&&this.processEdges(),lh(this.pickingState,this.internals),uh(r,this.pickingState)||this.internals.hoverResolver.invalidate(),this.pendingProcess="none",this.emit("afterProcess")}},{key:"render",value:function(){var e=this;if(this.contextLost)return this;this.emit("beforeRender");var r=function(){return e.internals.hoverResolver.frameRendered(),e.emit("afterRender"),e};if(this.renderFrame&&(cancelAnimationFrame(this.renderFrame),this.renderFrame=null),this.resize(),(this.pendingProcess!=="none"||this.needToRefreshState)&&(this.labelRenderer.labelsDirty=!0),this.pendingProcess!=="none"&&this.processData(),this.needToRefreshState&&this.refreshState(),this.needToRefreshState=!1,this.stateManager.clearDirtyTracking(),this.pendingProcess!=="none"&&this.processData(),this.clear(),this.resetWebGLTexture(),!this.internals.graph.order)return r();var i=this.mouseCaptor,o=this.camera.isAnimating()||i.isMoving||i.draggedEvents||i.currentWheelDirection;if(this.refreshMatrices(),this.frameId++,this.internals.settings.renderEdgeLabels&&!this.internals.edgeLabelProgram){var s=this.createEdgeLabelPrograms(),l=s.labelProgram,d=s.labelBackgroundProgram;this.internals.edgeLabelProgram=l,this.internals.edgeLabelBackgroundProgram=d}var u=this.internals.settings.DEBUG_logRenderStats?this.getDebugPrograms():null;u&&u.forEach(function(ue){return ue.resetDebugStats()}),this.internals.settings.DEBUG_gpuTimerQueries&&this.beginGpuTimerQuery(),this.internals.nodeFrameTexture.ensureCapacity(this.internals.nodeDataTexture.getCapacity()),this.internals.edgeFrameTexture.ensureCapacity(this.internals.edgeDataTexture.getCapacity());var c=this.getRenderParams(),f=$e.edge.writesPickingThisFrame(this.internals)?c:q(q({},c),{},{pickingFrameBuffer:null});this.labelRenderer.resetFrame();var h=this.webGLContext,v=Math.ceil(this.width*this.internals.pixelRatio/this.internals.settings.pickingDownSizingRatio),g=Math.ceil(this.height*this.internals.pixelRatio/this.internals.settings.pickingDownSizingRatio);if(h.bindFramebuffer(h.FRAMEBUFFER,this.pickingFrameBuffer),h.viewport(0,0,v,g),h.clear(h.COLOR_BUFFER_BIT|h.DEPTH_BUFFER_BIT),h.bindFramebuffer(h.FRAMEBUFFER,null),h.viewport(0,0,this.width*this.internals.pixelRatio,this.height*this.internals.pixelRatio),h.clear(h.COLOR_BUFFER_BIT|h.DEPTH_BUFFER_BIT),this.internals.nodeDataTexture.upload(),this.internals.edgeDataTexture.upload(),this.nodeProgram.uploadLayerTexture(),this.edgeProgram.uploadAttributeTexture(),this.emit("afterTexturesUpload"),this.internals.nodeDataTexture.bind(Ss),this.internals.edgeDataTexture.bind(Es),this.edgeFramePass.run(c,this.internals.edgeFrameTexture,this.internals.edgeDataTexture.getHighWaterMark(),this.edgeProgram.getAttributeTexture(),this.nodeProgram.getAttributeTexture()),this.internals.edgeFrameTexture.bind(_s),this.internals.settings.renderLabels){this.labelRenderer.computeDisplayedNodeLabels();var m=this.labelRenderer.buildFramePassPoints(),p=m.data,y=m.count;this.nodeFramePass.run(p,y,this.internals.nodeFrameTexture,c,this.nodeProgram.getAttributeTexture()),this.internals.nodeFrameTexture.bind(Ts)}this.internals.settings.renderEdgeLabels&&this.labelRenderer.computeDisplayedEdgeLabels();var x=V(this.customLayerPrograms.values()),S;try{for(x.s();!(S=x.n()).done;){var _=S.value.program;_.preRender&&_.preRender(c)}}catch(ue){x.e(ue)}finally{x.f()}h.bindFramebuffer(h.FRAMEBUFFER,null),h.viewport(0,0,this.width*this.internals.pixelRatio,this.height*this.internals.pixelRatio),h.blendFunc(h.ONE,h.ONE_MINUS_SRC_ALPHA);var T=!this.internals.settings.hideLabelsOnMove||!o,C=V(this.depthLayers),D;try{for(C.s();!(D=C.n()).done;){var P=D.value,k=V(this.customLayerPrograms.values()),I;try{for(k.s();!(I=k.n()).done;){var L=I.value;L.depth===P&&L.program.render(c)}}catch(ue){k.e(ue)}finally{k.f()}var G=this.depthRanges.edges[P];if(G&&(!this.internals.settings.hideEdgesOnMove||!o)){var A=V(G),R;try{for(A.s();!(R=A.n()).done;){var z=R.value,B=z.offset,M=z.count;M>0&&this.edgeProgram.render(f,B,M)}}catch(ue){A.e(ue)}finally{A.f()}}this.internals.settings.renderEdgeLabels&&T&&(this.labelRenderer.renderEdgeLabelBackgrounds($e.edgeLabel.writesPickingThisFrame(this.internals)?c:q(q({},c),{},{pickingFrameBuffer:null}),P),this.labelRenderer.renderEdgeLabels(c,P)),this.labelRenderer.cacheAttachments(P),this.labelRenderer.renderBackdrops(q(q({},c),{},{pickingFrameBuffer:null}),P);var W=this.depthRanges.nodes[P];if(W){var H=V(W),Y;try{for(H.s();!(Y=H.n()).done;){var ee=Y.value,he=ee.offset,J=ee.count;J>0&&this.nodeProgram.render(c,he,J)}}catch(ue){H.e(ue)}finally{H.f()}}T&&(this.labelRenderer.renderAttachments(q(q({},c),{},{pickingFrameBuffer:null}),P),this.labelRenderer.renderLabelBackgrounds($e.nodeLabel.writesPickingThisFrame(this.internals)?c:q(q({},c),{},{pickingFrameBuffer:null}),P),this.internals.settings.renderLabels&&this.labelRenderer.renderWebGLLabels(c,P))}}catch(ue){C.e(ue)}finally{C.f()}return this.labelRenderer.labelsDirty=!1,this.internals.settings.DEBUG_displayPickingLayer&&(h.bindFramebuffer(h.READ_FRAMEBUFFER,this.pickingFrameBuffer),h.bindFramebuffer(h.DRAW_FRAMEBUFFER,null),h.blitFramebuffer(0,0,v,g,0,0,this.width*this.internals.pixelRatio,this.height*this.internals.pixelRatio,h.COLOR_BUFFER_BIT,h.NEAREST)),this.internals.settings.DEBUG_gpuTimerQueries&&this.endGpuTimerQuery(),this.pollGpuTimerQueries(),u&&this.logRenderStats(u),r()}},{key:"getDebugPrograms",value:function(){return[this.nodeProgram,this.edgeProgram,this.internals.labelProgram,this.internals.edgeLabelProgram,this.internals.edgeLabelBackgroundProgram,this.internals.backdropProgram,this.internals.labelBackgroundProgram,this.internals.attachmentProgram].filter(function(e){return e!==null})}},{key:"logRenderStats",value:function(e){var r={},i=V(e),o;try{for(i.s();!(o=i.n()).done;){var s=o.value;r[s.constructor.name]=q({},s.debugStats)}}catch(l){i.e(l)}finally{i.f()}console.log("[sigma] DEBUG_logRenderStats: frame #".concat(this.frameId)),console.table(r)}},{key:"getGpuTimerExtension",value:function(){return this.gpuTimerExt===void 0&&(this.gpuTimerExt=this.webGLContext.getExtension("EXT_disjoint_timer_query_webgl2"),this.gpuTimerExt||console.warn("Sigma: DEBUG_gpuTimerQueries is enabled, but this browser/driver doesn't support EXT_disjoint_timer_query_webgl2.")),this.gpuTimerExt}},{key:"beginGpuTimerQuery",value:function(){var e=this.getGpuTimerExtension();if(e){var r=this.webGLContext,i=r.createQuery();i&&(r.beginQuery(e.TIME_ELAPSED_EXT,i),this.activeGpuTimerQuery=i)}}},{key:"endGpuTimerQuery",value:function(){!this.gpuTimerExt||!this.activeGpuTimerQuery||(this.webGLContext.endQuery(this.gpuTimerExt.TIME_ELAPSED_EXT),this.pendingGpuTimerQueries.push({query:this.activeGpuTimerQuery,frameId:this.frameId}),this.activeGpuTimerQuery=null)}},{key:"pollGpuTimerQueries",value:function(){if(this.pendingGpuTimerQueries.length!==0){var e=this.webGLContext,r=this.gpuTimerExt;if(!r){this.pendingGpuTimerQueries.forEach(function(c){var f=c.query;return e.deleteQuery(f)}),this.pendingGpuTimerQueries=[];return}var i=e.getParameter(r.GPU_DISJOINT_EXT),o=[],s=V(this.pendingGpuTimerQueries),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;if(!e.getQueryParameter(d.query,e.QUERY_RESULT_AVAILABLE)){o.push(d);continue}if(!i){var u=e.getQueryParameter(d.query,e.QUERY_RESULT);console.log("[sigma] DEBUG_gpuTimerQueries: frame #".concat(d.frameId," GPU time = ").concat((u/1e6).toFixed(2),"ms"))}e.deleteQuery(d.query)}}catch(c){s.e(c)}finally{s.f()}this.pendingGpuTimerQueries=o}}},{key:"postEvaluateNode",value:function(e,r,i){var o=e;o.x===void 0&&(o.x=r.x),o.y===void 0&&(o.y=r.y),e.highlighted=i.isHighlighted;for(var s=0,l=this.nodeVariableEntries.length;s<l;s++){var d,u,c=Se(this.nodeVariableEntries[s],2),f=c[0],h=c[1];o[f]=(d=(u=o[f])!==null&&u!==void 0?u:r[f])!==null&&d!==void 0?d:h.default}}},{key:"addNode",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:this.internals.graph.getNodeAttributes(e),i=this.stateManager.peekNodeState(e),o=this.nodeStyle(r,i,this.stateManager.graphState,this.internals.graph,this.internals.nodeDataCache[e]);if(this.postEvaluateNode(o,r,i),this.nodeReducer){var s=this.nodeReducer(e,o,r,i,this.stateManager.graphState,this.internals.graph);o=q(q({},o),s)}if(typeof o.x!="number"||typeof o.y!="number")throw new Error('Sigma: could not find a valid position (x, y) for node "'.concat(e,'". ')+"Provide coordinates via node attributes, styles, or a nodeReducer.");this.internals.nodeShapeMap?(!o.shape||!(o.shape in this.internals.nodeShapeMap))&&(o.shape=Object.keys(this.internals.nodeShapeMap)[0]):this.nodeShapeSlug&&(o.shape=this.nodeShapeSlug),this.internals.nodeDataCache[e]=o,this.nodeDataByRow[this.internals.nodeDataTexture.allocate(e)]=o,this.nodeGraphCoords[e]={x:o.x,y:o.y},It(this.internals.nodesWithForcedLabels,e,xt(o)),It(this.internals.nodesWithBackdrop,e,dr(o)),this.nodeBuckets.set(e,o.depth)}},{key:"updateNode",value:function(e){this.addNode(e);var r=this.internals.nodeDataCache[e];this.normalizationFunction.applyTo(r)}},{key:"moveNodes",value:function(e,r){var i=this.internals.nodeStyleAnalysis,o=i.dependency,s=i.xAttribute,l=i.yAttribute,d=i.positionsFromAttributes;if(!d||o==="graph-state"||!r.every(function(p){return p===s||p===l}))return!1;for(var u=this.internals.graph,c=0,f=e.length;c<f;c++){var h=""+e[c],v=u.getNodeAttributes(h),g=v[s],m=v[l];typeof g=="number"&&typeof m=="number"?this.nodeGraphCoords[h]={x:g,y:m}:this.updateNode(h)}return this.pendingProcess==="none"&&(this.pendingProcess="nodes"),this.scheduleRender(),!0}},{key:"removeNode",value:function(e){vs(this.pickingState,"node",e),this.nodeBuckets.remove(e),delete this.internals.nodeDataCache[e],delete this.nodeGraphCoords[e],delete this.nodeProgramIndex[e];var r=this.internals.nodeDataTexture.getIndex(e);r>=0&&(this.nodeDataByRow[r]=void 0),this.internals.nodeDataTexture.free(e),this.internals.dragManager.removeNode(e),this.stateManager.removeNode(e),this.internals.nodesWithForcedLabels.delete(e),this.internals.nodesWithBackdrop.delete(e)}},{key:"postEvaluateEdge",value:function(e,r){for(var i=e,o=0,s=this.edgeVariableEntries.length;o<s;o++){var l,d,u=Se(this.edgeVariableEntries[o],2),c=u[0],f=u[1];i[c]=(l=(d=i[c])!==null&&d!==void 0?d:r[c])!==null&&l!==void 0?l:f.default}}},{key:"applyEdgeSpread",value:function(e,r,i){var o;if(!(i.parallelCount<=1)){var s=this.internals.graph.source(e),l=this.internals.graph.target(e),d=s===l,u=d?r.selfLoopPath||r.path:r.parallelPath||r.path,c=u?this.edgePathsByName.get(u):void 0;if(c!=null&&c.spread){var f=(o=r.parallelSpread)!==null&&o!==void 0?o:.25,h=c.spread.compute(i.parallelIndex,i.parallelCount,f);!d&&this.internals.graph.isDirected(e)&&s>l&&(h=-h),r[c.spread.variable]=h}}}},{key:"addEdge",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:this.internals.graph.getEdgeAttributes(e),i=arguments.length>2&&arguments[2]!==void 0?arguments[2]:this.allocateEdge(e,this.internals.graph.source(e),this.internals.graph.target(e)),o=this.stateManager.peekEdgeState(e),s=this.edgeStyle(r,o,this.stateManager.graphState,this.internals.graph);if(this.postEvaluateEdge(s,r),this.edgeReducer){var l=this.edgeReducer(e,s,r,o,this.stateManager.graphState,this.internals.graph);s=q(q({},s),l)}this.applyEdgeSpread(e,s,o);var d=this.getDepthLayerIndex(s.depth);this.internals.edgeData[i]=s,this.edgeIsParallel[i]=o.parallelCount>1,this.edgeDepths[i]=d,It(this.internals.edgesWithForcedLabels,e,xt(s))}},{key:"addAllEdges",value:function(){var e=this,r=this.internals.graph,i=this.internals.edgeDataTexture,o=this.internals.nodeDataTexture.getHighWaterMark(),s=new Float64Array(r.size);r.forEachEdge(function(d,u,c,f){var h=e.allocateEdge(d,c,f),v=i.getSourceIndex(h),g=i.getTargetIndex(h);s[h]=v<g?v*o+g:g*o+v}),this.stateManager.resetParallelStates(),this.edgeGroups.rebuild(s,function(d){return i.getKeyAt(d)});var l=0;r.forEachEdge(function(d,u){return e.addEdge(d,u,l++)})}},{key:"allocateEdge",value:function(e,r,i){var o=this.internals.edgeDataTexture,s=this.internals.nodeDataTexture,l=o.allocate(e);return o.setExtremities(l,s.getIndex(r),s.getIndex(i)),l}},{key:"getDepthLayerIndex",value:function(e){var r=this.depthLayerIndex.get(e);if(r===void 0)throw new Error('Sigma: "'.concat(e,'" is not a declared depth layer'));return r}},{key:"updateEdge",value:function(e){this.addEdge(e)}},{key:"removeEdge",value:function(e){vs(this.pickingState,"edge",e);var r=this.internals.edgeDataTexture.getIndex(e);r>=0&&(this.internals.edgeData[r]=void 0,this.edgePositions[r]=-1),this.internals.edgeDataTexture.free(e),this.stateManager.removeEdge(e),this.internals.edgesWithForcedLabels.delete(e)}},{key:"clearNodeIndices",value:function(){var e;this.labelRenderer.resetLabelGrid(),this.autoRescaleFrozen||(this.nodeExtent={x:[0,1],y:[0,1]}),this.internals.nodeDataCache={},this.nodeGraphCoords={},this.nodeProgramIndex={},this.nodeDataByRow=[],(e=this.internals.nodeDataTexture)===null||e===void 0||e.clear(),this.internals.nodesWithForcedLabels.clear(),this.internals.nodesWithBackdrop.clear(),this.prevNodeVisibilities={},this.nodeBuckets.clearAll(),this.depthRanges.nodes={}}},{key:"clearEdgeIndices",value:function(){var e;this.internals.edgeData=[],this.edgeIsParallel=[],this.edgeDepths=[],this.edgePositions=[],(e=this.internals.edgeDataTexture)===null||e===void 0||e.clear(),this.internals.edgesWithForcedLabels.clear(),this.depthRanges.edges={},this.edgeGroups.clear()}},{key:"clearIndices",value:function(){this.clearEdgeIndices(),this.clearNodeIndices()}},{key:"clearNodeState",value:function(){this.labelRenderer.resetFrame(),this.internals.nodesWithBackdrop.clear(),this.internals.dragManager.clear(),this.autoRescaleFrozen=!1,this.stateManager.clearNodes(),Ca(this.pickingState,"node")}},{key:"clearEdgeState",value:function(){this.labelRenderer.clearEdgeLabels(),this.stateManager.clearEdges(),Ca(this.pickingState,"edge")}},{key:"clearState",value:function(){this.clearEdgeState(),this.clearNodeState(),this.stateManager.resetGraphState()}},{key:"addNodeToProgram",value:function(e,r){var i,o=arguments.length>2&&arguments[2]!==void 0?arguments[2]:Et(this.pickingState,"node",e),s=this.internals.nodeDataCache[e];sn((i=this.internals.nodeDataTexture).updateNode,i,[e,s.x,s.y,s.size,this.getNodeShapeId(s)].concat(re(ca(s)),[s.color]));var l=this.internals.nodeDataTexture.getIndex(e);this.nodeProgram.process(o,r,s,l),this.nodeProgramIndex[e]=r}},{key:"addEdgeToProgram",value:function(e,r,i){var o=this.internals.edgeData[e],s=this.internals.edgeDataTexture,l=s.getSourceIndex(e),d=s.getTargetIndex(e),u=l===d,c=this.edgeProgram.resolveEdgeIds(o,u,!u&&this.edgeIsParallel[e]),f=c.pathId,h=c.headId,v=c.tailId,g=c.headLengthRatio,m=c.tailLengthRatio;s.updateEdge(e,o.size,g,m,f,h,v),this.edgeProgram.process(i,r,this.nodeDataByRow[l],this.nodeDataByRow[d],o,e),this.edgePositions[e]=r}},{key:"getRenderParams",value:function(){return{frameId:this.frameId,matrix:this.matrix,invMatrix:this.invMatrix,width:this.width,height:this.height,pixelRatio:this.internals.pixelRatio,zoomRatio:this.camera.ratio,cameraAngle:this.camera.angle,sizeRatio:1/this.scaleSize(),correctionRatio:this.correctionRatio,downSizingRatio:this.internals.settings.pickingDownSizingRatio,minEdgeThickness:this.internals.settings.minEdgeThickness,minNodeSize:this.internals.settings.minNodeSize,antiAliasingFeather:this.internals.settings.antiAliasingFeather,nodePickingPadding:this.internals.settings.nodePickingPadding,edgePickingPadding:this.internals.settings.edgePickingPadding,labelPickingPadding:this.internals.settings.labelPickingPadding,nodeDataTextureUnit:Ss,nodeDataTextureWidth:this.internals.nodeDataTexture.getTextureWidth(),nodeFrameTextureUnit:Ts,nodeFrameTextureWidth:this.internals.nodeFrameTexture.getTextureWidth(),edgeDataTextureUnit:Es,edgeDataTextureWidth:this.internals.edgeDataTexture.getTextureWidth(),edgeFrameTextureUnit:_s,edgeFrameTextureWidth:this.internals.edgeFrameTexture.getTextureWidth(),pickingFrameBuffer:this.pickingFrameBuffer,labelPixelSnapping:this.internals.settings.labelPixelSnapping?1:0}}},{key:"getStagePadding",value:function(){var e=this.internals.settings,r=e.stagePadding,i=e.autoRescale;return i&&r||0}},{key:"getLayerElement",value:function(e){if(e==="mouse")return this.mouseLayer;var r=this.extraElements[e];if(!r)throw new Error('Sigma: layer "'.concat(e,'" does not exist'));return r}},{key:"initWebGLContext",value:function(){var e=this,r=this.createWebGLContext("stage");this.stageCanvas=this.extraElements.stage,this.webGLContext=r,this.stageCanvas.addEventListener("webglcontextlost",function(i){e.webGLContext&&(i.preventDefault(),e.contextLost=!0,e.renderFrame&&(cancelAnimationFrame(e.renderFrame),e.renderFrame=null),e.gpuTimerExt=void 0,e.activeGpuTimerQuery=null,e.pendingGpuTimerQueries=[],e.emit("webglContextLost"))}),this.stageCanvas.addEventListener("webglcontextrestored",function(){requestAnimationFrame(function(){e.webGLContext&&!e.webGLContext.isContextLost()&&e.restoreWebGLContext()})}),this.initPickingFramebuffer()}},{key:"initPickingFramebuffer",value:function(){var e=this.webGLContext,r=e.createFramebuffer();if(!r)throw new Error("Sigma: cannot create picking frame buffer");e.bindFramebuffer(e.FRAMEBUFFER,r);var i=e.createTexture();if(!i)throw new Error("Sigma: cannot create picking texture");e.bindTexture(e.TEXTURE_2D,i),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,null),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,i,0);var o=e.createRenderbuffer();if(!o)throw new Error("Sigma: cannot create picking depth buffer");if(e.bindRenderbuffer(e.RENDERBUFFER,o),e.renderbufferStorage(e.RENDERBUFFER,e.DEPTH_COMPONENT16,1,1),e.framebufferRenderbuffer(e.FRAMEBUFFER,e.DEPTH_ATTACHMENT,e.RENDERBUFFER,o),e.checkFramebufferStatus(e.FRAMEBUFFER)!==e.FRAMEBUFFER_COMPLETE)throw new Error("Sigma: picking framebuffer is not complete");e.bindFramebuffer(e.FRAMEBUFFER,null),this.pickingFrameBuffer=r,this.pickingTexture=i,this.pickingDepthBuffer=o}},{key:"initPrograms",value:function(e,r){var i=this,o=this.webGLContext,s=Qo(o,this.pickingFrameBuffer,i,e?.nodes,r.antialiasNodes),l=s.nodeProgram,d=s.labelProgram,u=s.backdropProgram,c=s.labelBackgroundProgram,f=s.attachmentProgram,h=s.framePass,v=s.shapeSlug,g=s.shapeNameToIndex,m=s.shapeGlobalIds,p=s.variables;this.nodeProgram=l,this.nodeFramePass=h,this.nodeVariableEntries=Object.entries(p),v&&(this.nodeShapeSlug=v);var y=Jo(o,this.pickingFrameBuffer,i,e?.edges,r.antialiasEdges,e?.nodes),x=y.edgeProgram,S=y.createLabelPrograms,_=y.framePass,T=y.variables,C=y.paths;return this.createEdgeLabelPrograms=S,this.edgeProgram=x,this.edgeFramePass=_,this.edgeVariableEntries=Object.entries(T),this.edgePathsByName=new Map(C.map(function(D){return[D.name,D]})),{labelProgram:d,edgeLabelProgram:null,edgeLabelBackgroundProgram:null,backdropProgram:u,labelBackgroundProgram:c,attachmentProgram:f,nodeShapeMap:g??null,nodeGlobalShapeIds:m??null}}},{key:"restoreWebGLContext",value:function(){var e,r,i,o,s,l=this.internals;this.initPickingFramebuffer(),(e=l.nodeDataTexture)===null||e===void 0||e.restore(),(r=l.nodeFrameTexture)===null||r===void 0||r.restore(),(i=l.edgeDataTexture)===null||i===void 0||i.restore(),(o=l.edgeFrameTexture)===null||o===void 0||o.restore(),(s=l.attachmentManager)===null||s===void 0||s.restore(),l.hoverResolver.reset(),Object.assign(l,this.initPrograms(l.primitives,l.settings));var d=V(this.customLayerPrograms.values()),u;try{for(d.s();!(u=d.n()).done;){var c=u.value;c.program.kill(),c.program=c.factory(this.webGLContext)}}catch(f){d.e(f)}finally{d.f()}this.contextLost=!1,this.emit("webglContextRestored"),this.refresh()}},{key:"createLayer",value:function(e,r){var i=arguments.length>2&&arguments[2]!==void 0?arguments[2]:{};if(this.extraElements[e])throw new Error('Sigma: a layer named "'.concat(e,'" already exists'));var o=en(r,{position:"absolute"},{class:"sigma-".concat(e)});return i.style&&Object.assign(o.style,i.style),this.extraElements[e]=o,"beforeLayer"in i&&i.beforeLayer?this.getLayerElement(i.beforeLayer).before(o):"afterLayer"in i&&i.afterLayer?this.getLayerElement(i.afterLayer).after(o):this.container.appendChild(o),o}},{key:"createCanvas",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{};return this.createLayer(e,"canvas",r)}},{key:"createWebGLContext",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},i=this.createCanvas(e,r);r.hidden&&i.remove();var o=i.getContext("webgl2",q({preserveDrawingBuffer:!1,antialias:!1,depth:!0},r));if(!o)throw new Error("Sigma: WebGL 2 is not supported by your browser. Please use a modern browser (Chrome 56+, Firefox 51+, Safari 15+, Edge 79+).");return o.blendFunc(o.ONE,o.ONE_MINUS_SRC_ALPHA),o}},{key:"killLayer",value:function(e){if(e==="stage"||e==="mouse")throw new Error('Sigma: cannot kill built-in layer "'.concat(e,'"'));var r=this.extraElements[e];if(!r)throw new Error("Sigma: cannot kill layer ".concat(e,", which does not exist"));return r.remove(),delete this.extraElements[e],this}},{key:"getWebGLContext",value:function(){if(!this.webGLContext)throw new Error("Sigma: WebGL context is not available");return this.webGLContext}},{key:"getNodeDataTexture",value:function(){if(!this.internals.nodeDataTexture)throw new Error("Sigma: node data texture is not available");return this.internals.nodeDataTexture}},{key:"getNormalizationFunction",value:function(){return this.normalizationFunction}},{key:"addCustomLayerProgram",value:function(e,r,i){var o;if(!this.depthLayers.includes(r))throw new Error('Sigma: cannot add custom layer program at depth "'.concat(r,'", ')+"it must be declared in primitives.depthLayers. Current layers: ".concat(this.depthLayers.join(", ")));(o=this.customLayerPrograms.get(e))===null||o===void 0||o.program.kill();var s=i(this.webGLContext);return this.customLayerPrograms.set(e,{depth:r,factory:i,program:s}),s.cacheData&&s.cacheData(),this.scheduleRender(),this}},{key:"removeCustomLayerProgram",value:function(e){var r=this.customLayerPrograms.get(e);return r&&(r.program.kill(),this.customLayerPrograms.delete(e),this.scheduleRender()),this}},{key:"getCamera",value:function(){return this.camera}},{key:"setCamera",value:function(e){return this.camera.cancelAnimation(),this.unbindCameraHandlers(),this.camera=e,this.bindCameraHandlers(),this.scheduleRender(),this}},{key:"getContainer",value:function(){return this.container}},{key:"getGraph",value:function(){return this.internals.graph}},{key:"setGraph",value:function(e){if(e===this.internals.graph)return this;for(var r=this.internals.dragManager,i=0,o=[r.pendingNode,(s=r.session)===null||s===void 0?void 0:s.node];i<o.length;i++){var s,l=o[i];l&&!e.hasNode(l)&&r.removeNode(l)}return this.stateManager.pruneNodes(function(d){return e.hasNode(d)}),this.stateManager.pruneEdges(function(d){return e.hasEdge(d)}),this.unbindGraphHandlers(),this.checkEdgesEventsFrame!==null&&(cancelAnimationFrame(this.checkEdgesEventsFrame),this.checkEdgesEventsFrame=null),this.internals.graph=e,this.edgeGroups.graph=e,r.graph=e,this.autoRescaleFrozen=!1,this.bindGraphHandlers(),this.refresh(),this}},{key:"getMouseCaptor",value:function(){return this.mouseCaptor}},{key:"getTouchCaptor",value:function(){return this.touchCaptor}},{key:"getDimensions",value:function(){return{width:this.width,height:this.height}}},{key:"getGraphDimensions",value:function(){var e=this.customBBox||this.nodeExtent;return{width:e.x[1]-e.x[0]||1,height:e.y[1]-e.y[0]||1}}},{key:"getNodeDisplayData",value:function(e){var r=this.internals.nodeDataCache[e];return r?Object.assign({},r):void 0}},{key:"getEdgeDisplayData",value:function(e){var r,i,o=this.internals.edgeData[(r=(i=this.internals.edgeDataTexture)===null||i===void 0?void 0:i.getIndex(""+e))!==null&&r!==void 0?r:-1];return o?Object.assign({},o):void 0}},{key:"getNodeState",value:function(e){return this.stateManager.getNodeState(e)}},{key:"getEdgeState",value:function(e){return this.stateManager.getEdgeState(e)}},{key:"getGraphState",value:function(){return this.stateManager.getGraphState()}},{key:"setNodeState",value:function(e,r){return this.stateManager.setNodeState(e,r),this}},{key:"setEdgeState",value:function(e,r){return this.stateManager.setEdgeState(e,r),this}},{key:"setGraphState",value:function(e){return this.stateManager.setGraphState(e),this}},{key:"_setPanning",value:function(e){this.stateManager.setGraphState({isPanning:e})}},{key:"_setZooming",value:function(e){this.stateManager.setGraphState({isZooming:e})}},{key:"_hasNodeDrag",value:function(){var e=this.internals.dragManager;return!!(e.pendingNode||e.session)}},{key:"_showGestureHint",value:function(e){var r=this.internals.settings;r.gestureTarget==="shared"&&(this.gestureHint=this.gestureHint||new Ah(this.container),this.gestureHint.show(e,r))}},{key:"setNodesState",value:function(e,r){return this.stateManager.setNodesState(e,r),this}},{key:"setEdgesState",value:function(e,r){return this.stateManager.setEdgesState(e,r),this}},{key:"updateContainerCursor",value:function(){var e=this.stateManager.hovered,r=this.resolvedStageStyle.cursor||"";this.container.style.cursor=e&&ch(this.internals,e)||r}},{key:"installStyles",value:function(e,r){var i,o,s=this,l={nodes:(i=e?.nodes)!==null&&i!==void 0?i:rr.nodes,edges:(o=e?.edges)!==null&&o!==void 0?o:rr.edges,stage:e?.stage},d=io(l.nodes),u=oo(l.edges),c=la(l.nodes);this.nodeReducer&&(c.dependency="graph-state");var f=la(l.edges);if(this.edgeReducer&&(f.dependency="graph-state"),r.enableNodeDrag){var h=c.xAttribute,v=c.yAttribute;if((!h||!v)&&!r.dragPositionToAttributes&&!r.setNodeDragPosition)throw new Error('Sigma: `enableNodeDrag` is true but position attribute names could not be inferred from styles. Either use attribute bindings for x/y in your node styles (e.g. `x: { attribute: "x" }`), or provide a `dragPositionToAttributes` or `setNodeDragPosition` setting.')}if(!(e!=null&&e.nodes)&&!na.every(function(g){return s.depthLayers.includes(g)}))throw new Error("Sigma: depthLayers must include ".concat(na.join(", ")," for the built-in node styles."));if(!(e!=null&&e.edges)&&!aa.every(function(g){return s.depthLayers.includes(g)}))throw new Error("Sigma: depthLayers must include ".concat(aa.join(", ")," for the built-in edge styles."));return this.stylesDeclaration=l,this.nodeStyle=d,this.edgeStyle=u,this.edgeStyleAnalysis=f,c}},{key:"refreshStageStyle",value:function(){var e=this.resolvedStageStyle.background;this.resolvedStageStyle=so(this.stylesDeclaration.stage,this.stateManager.graphState);var r=this.resolvedStageStyle.background;r!==e&&(this.container.style.backgroundColor=r??""),this.updateContainerCursor()}},{key:"getNodeDisplayedLabels",value:function(){return new Set(this.labelRenderer.displayedNodeLabels)}},{key:"getEdgeDisplayedLabels",value:function(){return new Set(this.labelRenderer.displayedEdgeLabels)}},{key:"getSettings",value:function(){return q({},this.internals.settings)}},{key:"getSetting",value:function(e){return this.internals.settings[e]}},{key:"getStyles",value:function(){return q({},this.stylesDeclaration)}},{key:"setStyles",value:function(e){return this.internals.nodeStyleAnalysis=this.installStyles(e,this.internals.settings),this.refreshStageStyle(),this.refresh(),this}},{key:"getPrimitives",value:function(){return q({},this.internals.primitives)}},{key:"setSetting",value:function(e,r){return this.internals.settings[e]=r,ga(this.internals.settings),this.handleSettingsUpdate(),this.scheduleRefresh(),this}},{key:"updateSetting",value:function(e,r){return this.setSetting(e,r(this.internals.settings[e])),this}},{key:"setSettings",value:function(e){return this.internals.settings=q(q({},this.internals.settings),e),ga(this.internals.settings),this.handleSettingsUpdate(),this.scheduleRefresh(),this}},{key:"resize",value:function(e){var r=this.width,i=this.height;if(this.width=this.container.offsetWidth,this.height=this.container.offsetHeight,this.internals.pixelRatio=wn(),this.width===0)if(this.internals.settings.allowInvalidContainer)this.width=1;else throw new Error("Sigma: Container has no width. You can set the allowInvalidContainer setting to true to stop seeing this error.");if(this.height===0)if(this.internals.settings.allowInvalidContainer)this.height=1;else throw new Error("Sigma: Container has no height. You can set the allowInvalidContainer setting to true to stop seeing this error.");if(!e&&r===this.width&&i===this.height)return this;this.labelRenderer.labelsDirty=!0,this.pendingProcess==="none"&&(this.pendingProcess="nodes");for(var o=0,s=[this.mouseLayer].concat(re(Object.values(this.extraElements)));o<s.length;o++){var l=s[o];l.style.width=this.width+"px",l.style.height=this.height+"px"}return this.webGLContext&&(this.stageCanvas.setAttribute("width",this.width*this.internals.pixelRatio+"px"),this.stageCanvas.setAttribute("height",this.height*this.internals.pixelRatio+"px"),this.webGLContext.viewport(0,0,this.width*this.internals.pixelRatio,this.height*this.internals.pixelRatio)),this.emit("resize"),this}},{key:"clear",value:function(){return this.emit("beforeClear"),this.webGLContext.bindFramebuffer(WebGLRenderingContext.FRAMEBUFFER,null),this.webGLContext.clear(WebGLRenderingContext.COLOR_BUFFER_BIT),this.emit("afterClear"),this}},{key:"scheduleStateRefresh",value:function(){this.needToRefreshState=!0,this.scheduleRender()}},{key:"refreshState",value:function(){var e=this;this.stateManager.flushGraphStateFlags();var r=this.stateManager.graphStateChanged&&this.internals.nodeStyleAnalysis.dependency==="graph-state",i=this.stateManager.graphStateChanged&&this.edgeStyleAnalysis.dependency==="graph-state",o=!1;if(r)this.internals.graph.forEachNode(function(h){e.refreshNodeState(h)&&(o=!0)});else if(this.internals.nodeStyleAnalysis.dependency!=="static"){var s=V(this.stateManager.dirtyNodes),l;try{for(s.s();!(l=s.n()).done;){var d=l.value;this.refreshNodeState(d)&&(o=!0)}}catch(h){s.e(h)}finally{s.f()}}if(i)this.internals.graph.forEachEdge(function(h){e.refreshEdgeState(h)&&(o=!0)});else if(this.edgeStyleAnalysis.dependency!=="static"){var u=V(this.stateManager.dirtyEdges),c;try{for(u.s();!(c=u.n()).done;){var f=c.value;this.refreshEdgeState(f)&&(o=!0)}}catch(h){u.e(h)}finally{u.f()}}this.stateManager.graphStateChanged&&this.stylesDeclaration.stage&&this.refreshStageStyle(),this.stateManager.clearDirtyTracking(),o&&(this.pendingProcess="full")}},{key:"refreshNodeState",value:function(e){var r=this.internals.nodeDataCache[e];if(!r||this.nodeReducer){var i,o,s,l,d=(i=this.internals.nodeDataCache[e])===null||i===void 0?void 0:i.depth,u=(o=this.internals.nodeDataCache[e])===null||o===void 0?void 0:o.zIndex,c=(s=this.internals.nodeDataCache[e])===null||s===void 0?void 0:s.labelAttachment;this.updateNode(e);var f=this.internals.nodeDataCache[e];this.internals.attachmentManager&&f.labelAttachment!==c&&this.internals.attachmentManager.invalidateNode(e);var h;this.internals.nodeShapeMap&&this.internals.nodeGlobalShapeIds&&f.shape&&f.shape in this.internals.nodeShapeMap?h=this.internals.nodeGlobalShapeIds[this.internals.nodeShapeMap[f.shape]]:h=kn(f.shape||"circle"),sn((l=this.internals.nodeDataTexture).updateNode,l,[e,f.x,f.y,f.size,h].concat(re(ca(f)),[f.color])),d&&f.depth!==d&&this.updateNodeDepthRanges(e,d,f.depth);var v=this.nodeProgramIndex[e];return v!==void 0&&(this.addNodeToProgram(e,v),this.nodeProgram.invalidateBuffers()),u!==void 0&&f.zIndex!==u}var g=this.internals.graph.getNodeAttributes(e),m=this.stateManager.peekNodeState(e),p=r.size,y=r.shape,x=r.depth,S=r.zIndex,_=r.labelAttachment,T=r.rotationAlignment,C=r.labelRotationAlignment,D=r.color;this.nodeStyle(g,m,this.stateManager.graphState,this.internals.graph,r),this.postEvaluateNode(r,g,m);var P=this.nodeGraphCoords[e],k=r.x!==P.x||r.y!==P.y;if(k&&(P.x=r.x,P.y=r.y),this.normalizationFunction.applyTo(r),this.internals.nodeShapeMap?(!r.shape||!(r.shape in this.internals.nodeShapeMap))&&(r.shape=Object.keys(this.internals.nodeShapeMap)[0]):this.nodeShapeSlug&&(r.shape=this.nodeShapeSlug),this.internals.attachmentManager&&r.labelAttachment!==_&&this.internals.attachmentManager.invalidateNode(e),It(this.internals.nodesWithForcedLabels,e,xt(r)),It(this.internals.nodesWithBackdrop,e,dr(r)),k||r.size!==p||r.shape!==y||r.rotationAlignment!==T||r.labelRotationAlignment!==C||r.color!==D){var I,L;this.internals.nodeShapeMap&&this.internals.nodeGlobalShapeIds&&r.shape&&r.shape in this.internals.nodeShapeMap?L=this.internals.nodeGlobalShapeIds[this.internals.nodeShapeMap[r.shape]]:L=kn(r.shape||"circle"),sn((I=this.internals.nodeDataTexture).updateNode,I,[e,r.x,r.y,r.size,L].concat(re(ca(r)),[r.color]))}this.nodeBuckets.set(e,r.depth),r.depth!==x&&this.updateNodeDepthRanges(e,x,r.depth);var G=this.nodeProgramIndex[e];return G!==void 0&&(this.addNodeToProgram(e,G),this.nodeProgram.invalidateBuffers()),r.zIndex!==S}},{key:"refreshEdgeState",value:function(e){var r,i=this.internals.edgeDataTexture,o=i.getIndex(e),s=this.internals.edgeData[o];if(!s||this.edgeReducer){var l,d=s?.depth,u=s?.zIndex;this.updateEdge(e);var c=i.getIndex(e),f=this.internals.edgeData[c];d&&f.depth!==d&&this.updateEdgeDepthRanges(c,d,f.depth);var h=(l=this.edgePositions[c])!==null&&l!==void 0?l:-1;return h>=0&&(this.addEdgeToProgram(c,h,Et(this.pickingState,"edge",e)),this.edgeProgram.invalidateBuffers()),u!==void 0&&f.zIndex!==u}var v=this.internals.graph.getEdgeAttributes(e),g=this.stateManager.peekEdgeState(e),m=s.depth,p=s.zIndex,y=s.size,x=s.path,S=s.selfLoopPath,_=s.parallelPath,T=s.head,C=s.tail;this.edgeStyle(v,g,this.stateManager.graphState,this.internals.graph,s),this.postEvaluateEdge(s,v),this.applyEdgeSpread(e,s,g),It(this.internals.edgesWithForcedLabels,e,xt(s)),this.edgeDepths[o]=this.getDepthLayerIndex(s.depth),this.edgeIsParallel[o]=g.parallelCount>1,s.depth!==m&&this.updateEdgeDepthRanges(o,m,s.depth);var D=(r=this.edgePositions[o])!==null&&r!==void 0?r:-1;if(D>=0){var P=s.size!==y||s.path!==x||s.selfLoopPath!==S||s.parallelPath!==_||s.head!==T||s.tail!==C,k=Et(this.pickingState,"edge",e);P?(this.addEdgeToProgram(o,D,k),this.edgeProgram.invalidateBuffers()):(this.edgeProgram.process(k,D,this.nodeDataByRow[i.getSourceIndex(o)],this.nodeDataByRow[i.getTargetIndex(o)],s,o),this.edgeProgram.invalidateBuffers())}return s.zIndex!==p}},{key:"refresh",value:function(e){var r=this,i=e?.skipIndexation!==void 0?e?.skipIndexation:!1,o=e?.schedule!==void 0?e.schedule:!1,s=!e||!e.partialGraph;if(s)this.clearEdgeIndices(),this.clearNodeIndices(),this.internals.graph.forEachNode(function(P,k){return r.addNode(P,k)}),this.addAllEdges(),this.pendingProcess="full";else{for(var l,d,u=((l=e.partialGraph)===null||l===void 0?void 0:l.nodes)||[],c=0,f=u?.length||0;c<f;c++){var h,v,g=""+u[c],m=(h=this.internals.nodeDataCache[g])===null||h===void 0?void 0:h.labelAttachment;if(this.updateNode(g),this.internals.attachmentManager&&((v=this.internals.nodeDataCache[g])!==null&&v!==void 0&&v.labelAttachment||m)&&this.internals.attachmentManager.invalidateNode(g),i){var p=this.nodeProgramIndex[g];if(p===void 0)throw new Error('Sigma: node "'.concat(g,`" can't be repaint`));this.addNodeToProgram(g,p)}}i&&u.length>0&&(this.nodeProgram.invalidateBuffers(),this.labelRenderer.labelsDirty=!0);for(var y=(e==null||(d=e.partialGraph)===null||d===void 0?void 0:d.edges)||[],x=0,S=y.length;x<S;x++){var _=""+y[x];if(this.updateEdge(_),i){var T,C=this.internals.edgeDataTexture.getIndex(_),D=(T=this.edgePositions[C])!==null&&T!==void 0?T:-1;if(D<0)throw new Error('Sigma: edge "'.concat(_,`" can't be repaint`));this.addEdgeToProgram(C,D,Et(this.pickingState,"edge",_))}}i&&y.length>0&&(this.edgeProgram.invalidateBuffers(),this.labelRenderer.labelsDirty=!0),!i&&this.pendingProcess!=="full"&&(this.pendingProcess=y.length>0?"full":"nodes")}return o?this.scheduleRender():this.render(),this}},{key:"scheduleRender",value:function(){var e=this;return this.renderFrame||(this.renderFrame=requestAnimationFrame(function(){e.render()})),this}},{key:"scheduleRefresh",value:function(e){return this.refresh(q(q({},e),{},{schedule:!0}))}},{key:"getViewportZoomedState",value:function(e,r){var i=this.camera.getState(),o=i.ratio,s=i.angle,l=i.x,d=i.y,u=this.internals.settings,c=u.minCameraRatio,f=u.maxCameraRatio;typeof f=="number"&&(r=Math.min(r,f)),typeof c=="number"&&(r=Math.max(r,c));var h=r/o,v={x:this.width/2,y:this.height/2},g=this.viewportToFramedGraph(e),m=this.viewportToFramedGraph(v);return{angle:s,x:(g.x-m.x)*(1-h)+l,y:(g.y-m.y)*(1-h)+d,ratio:r}}},{key:"viewRectangle",value:function(){var e=this.viewportToFramedGraph({x:0,y:0}),r=this.viewportToFramedGraph({x:this.width,y:0}),i=this.viewportToFramedGraph({x:0,y:this.height});return{x1:e.x,y1:e.y,x2:r.x,y2:r.y,height:r.y-i.y}}},{key:"framedGraphToViewport",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},i=!!r.cameraState||!!r.viewportDimensions||!!r.graphDimensions||!!r.padding,o=r.matrix||(i?yt(r.cameraState||this.camera.getState(),r.viewportDimensions||this.getDimensions(),r.graphDimensions||this.getGraphDimensions(),r.padding||this.getStagePadding()):this.matrix),s=Kt(o,e);return{x:(1+s.x)*this.width/2,y:(1-s.y)*this.height/2}}},{key:"viewportToFramedGraph",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},i=!!r.cameraState||!!r.viewportDimensions||!!r.graphDimensions||!!r.padding,o=r.matrix||(i?yt(r.cameraState||this.camera.getState(),r.viewportDimensions||this.getDimensions(),r.graphDimensions||this.getGraphDimensions(),r.padding||this.getStagePadding(),!0):this.invMatrix),s=Kt(o,{x:e.x/this.width*2-1,y:1-e.y/this.height*2});return isNaN(s.x)&&(s.x=0),isNaN(s.y)&&(s.y=0),s}},{key:"viewportToGraph",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{};return this.normalizationFunction.inverse(this.viewportToFramedGraph(e,r))}},{key:"graphToViewport",value:function(e){var r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{};return this.framedGraphToViewport(this.normalizationFunction(e),r)}},{key:"graphToFramedGraph",value:function(e){return this.normalizationFunction(e)}},{key:"framedGraphToGraph",value:function(e){return this.normalizationFunction.inverse(e)}},{key:"getGraphToViewportRatio",value:function(){var e={x:0,y:0},r={x:1,y:1},i=Math.sqrt(Math.pow(e.x-r.x,2)+Math.pow(e.y-r.y,2)),o=this.graphToViewport(e),s=this.graphToViewport(r),l=Math.sqrt(Math.pow(o.x-s.x,2)+Math.pow(o.y-s.y,2));return l/i}},{key:"computeNodeExtent",value:function(){var e=this.nodeGraphCoords,r=Object.keys(e);if(!r.length)return{x:[0,1],y:[0,1]};for(var i=1/0,o=-1/0,s=1/0,l=-1/0,d=0,u=r.length;d<u;d++){var c=e[r[d]],f=c.x,h=c.y;f<i&&(i=f),f>o&&(o=f),h<s&&(s=h),h>l&&(l=h)}return{x:[i,o],y:[s,l]}}},{key:"getBBox",value:function(){return this.nodeExtent}},{key:"getCustomBBox",value:function(){return this.customBBox}},{key:"setCustomBBox",value:function(e){return this.customBBox=e,this.scheduleRender(),this}},{key:"kill",value:function(){var e,r,i,o,s;this.emit("kill"),this.removeAllListeners(),this.camera.cancelAnimation(),this.unbindCameraHandlers(),window.removeEventListener("resize",this.activeListeners.handleResize),this.mouseCaptor.kill(),this.touchCaptor.kill(),this.internals.hoverResolver.kill(),this.unbindGraphHandlers(),this.clearIndices(),this.clearState(),this.internals.nodeDataCache={},this.internals.edgeData=[],this.renderFrame&&(cancelAnimationFrame(this.renderFrame),this.renderFrame=null);for(var l=this.container;l.firstChild;)l.removeChild(l.firstChild);this.nodeProgram.kill(),this.nodeFramePass.kill(),this.edgeProgram.kill(),this.edgeFramePass.kill(),this.internals.labelProgram.kill(),(e=this.internals.edgeLabelProgram)===null||e===void 0||e.kill(),(r=this.internals.edgeLabelBackgroundProgram)===null||r===void 0||r.kill(),this.internals.backdropProgram.kill(),this.internals.labelBackgroundProgram.kill(),(i=this.internals.attachmentProgram)===null||i===void 0||i.kill(),(o=this.internals.attachmentManager)===null||o===void 0||o.kill(),this.internals.attachmentProgram=null,this.internals.attachmentManager=null;var d=V(this.customLayerPrograms.values()),u;try{for(d.s();!(u=d.n()).done;){var c=u.value.program;c.kill()}}catch(v){d.e(v)}finally{d.f()}if(this.customLayerPrograms.clear(),this.sdfAtlas&&(this.sdfAtlas=null),this.internals.nodeDataTexture&&(this.internals.nodeDataTexture.kill(),this.internals.nodeDataTexture=null),this.internals.nodeFrameTexture&&(this.internals.nodeFrameTexture.kill(),this.internals.nodeFrameTexture=null),this.internals.edgeDataTexture&&(this.internals.edgeDataTexture.kill(),this.internals.edgeDataTexture=null),this.internals.edgeFrameTexture&&(this.internals.edgeFrameTexture.kill(),this.internals.edgeFrameTexture=null),this.webGLContext){var f;(f=this.webGLContext.getExtension("WEBGL_lose_context"))===null||f===void 0||f.loseContext(),this.webGLContext=null}(s=this.gestureHint)===null||s===void 0||s.kill(),this.gestureHint=null,this.mouseLayer.remove();for(var h in this.extraElements)this.extraElements[h].remove();this.extraElements={}}},{key:"scaleSize",value:function(){var e=arguments.length>0&&arguments[0]!==void 0?arguments[0]:1,r=arguments.length>1&&arguments[1]!==void 0?arguments[1]:this.camera.ratio;return e/this.internals.settings.zoomToSizeRatioFunction(r)*(this.getSetting("itemSizesReference")==="positions"?r*this.graphToViewportRatio:1)}},{key:"getStageCanvas",value:function(){return this.stageCanvas}},{key:"getMouseLayer",value:function(){return this.mouseLayer}}])})(ua),Cs=Nh;var hn=Object.freeze({x:.5,y:.5,ratio:1,angle:0});function Pr(a,n,t){return Math.min(t,Math.max(n,a))}function Mh(){try{return!!document.createElement("canvas").getContext("webgl2")}catch{return!1}}function Fr(a){return(a.kind==="source"?5.4:6.4)+Math.min(8,Math.sqrt(Math.max(0,a.degree||0))*2.05)}function Gh(a){let n=new Map,t=new Map,e=new Map,r=new Map,i=(o,s)=>{if(o===s)return;let l=n.get(o)??new Set;l.add(s),n.set(o,l)};for(let o of a){i(o.source,o.target),i(o.target,o.source);for(let s of[o.source,o.target]){let l=t.get(s)??new Set;l.add(o.id),t.set(s,l)}e.set(o.id,{source:o.source,target:o.target}),r.set(o.id,o)}return{neighbors:n,edgesByNode:t,edgeEnds:e,edgeById:r}}function ks(a){let{container:n,nodes:t,edges:e,positions:r,palette:i,callbacks:o}=a;if(!Mh())return null;let s=new Map(t.map(N=>[N.id,N])),{neighbors:l,edgesByNode:d,edgeEnds:u,edgeById:c}=Gh(e),f=new De({type:"directed",multi:!0,allowSelfLoops:!1});for(let N of t){let ae=r.get(N.id)??{x:.5,y:.5};f.addNode(N.id,{x:ae.x,y:ae.y,label:N.label,size:Fr(N),color:Dt(N,i),degree:N.degree||0,kind:N.kind})}for(let N of e)if(!(!f.hasNode(N.source)||!f.hasNode(N.target)||N.source===N.target)&&!f.hasEdge(N.id))try{f.addEdgeWithKey(N.id,N.source,N.target,{label:N.label,color:vn(N,i),size:N.kind==="evidence"?.7:1,kind:N.kind})}catch{}let h=null,v=i,g=null,m=null,p=1,y=!1,x=new Set,S=new Set,_=window.matchMedia("(max-width: 760px)").matches,T=t.length>450||e.length>1400,C=T?document.createElement("canvas"):null,D=C?C.getContext("2d"):null,P=0,k=(N,ae)=>!!N&&(N===ae||l.get(N)?.has(ae)),I=()=>_?p<=.62:p<=.82||t.length<=34,L=()=>!(p>1.7&&e.length>150);function G(N,ae,fe,pe,oe){let F=s.get(N);if(!F)return ae;let ne=Fr(F),Z=!T,K=Z&&!!(oe?.hasHovered||oe?.hasHighlighted),ge=Z&&!!(pe?.isHovered||pe?.isHighlighted),de=Z&&!!pe?.isHovered,ce=Z?ge||N===m:!1,ve=I()&&(F.kind!=="source"||p<=.62),xe=Dt(F,v),Ce=ne,ke=1;return K&&!ge&&(xe=v.muted,ke=.2,Ce=ne*.82),(de||N===m)&&(Ce=ne+(N===m?3.2:2.2)),{...ae,label:F.label,color:xe,size:Ce,opacity:ke,highlighted:ce,labelColor:v.label,labelSize:12,labelVisibility:ce?"visible":ve?t.length<=80&&!_?"visible":"auto":"hidden",backdropVisibility:Z&&N===m?"visible":"hidden",backdropColor:v.backdrop,backdropLabelPadding:4}}function A(N,ae,fe,pe,oe){if(!u.get(N))return ae;if(!T&&!!(oe?.hasHovered||oe?.hasHighlighted)){if(!pe?.isHighlighted)return{...ae,visibility:"hidden"};let Z=c.get(N)?.kind;return{...ae,visibility:"visible",color:Z==="evidence"?v.edgeEvidence:v.edgeStrong,size:Math.max(1.35,ae.size||1),opacity:1}}return L()?{...ae,visibility:"visible",color:vn(c.get(N)||{kind:"markdown"},v),opacity:.9}:{...ae,visibility:"hidden"}}try{if(!f.order)return null;h=new Cs(f,n,{settings:{renderLabels:!0,renderEdgeLabels:!1,hideEdgesOnMove:!1,hideLabelsOnMove:!1,enableEdgeEvents:!1,enableNodeDrag:!1,labelRenderedSizeThreshold:t.length<=80?1:t.length<=400?5:7,labelDensity:.62,labelGridCellSize:68,minCameraRatio:.18,maxCameraRatio:8,autoRescale:!0,autoRescaleContent:"positions",itemSizesReference:"screen",stagePadding:_?100:76,inertiaDuration:140,doubleClickZoomingRatio:1.6,doubleClickZoomingDuration:180},nodeReducer:G,edgeReducer:A});let N=h.stateManager;if(N&&typeof N.setGraphState=="function"){let ae=N.setGraphState.bind(N);N.setGraphState=fe=>{if(!fe||typeof fe!="object")return;let pe={...fe};delete pe.isPanning,delete pe.isZooming,delete pe.isIdle,Object.keys(pe).length>0&&ae(pe)}}}catch{try{h?.kill()}catch{}return n.replaceChildren(),null}let R=h.getCamera(),z=()=>{!y&&h&&h.refresh({schedule:!0})},B=()=>{if(P=0,y||!C||!D||!h)return;let N=g||m,ae=Math.max(1,n.clientWidth),fe=Math.max(1,n.clientHeight),pe=Math.min(2,window.devicePixelRatio||1);(C.width!==Math.round(ae*pe)||C.height!==Math.round(fe*pe))&&(C.width=Math.round(ae*pe),C.height=Math.round(fe*pe));let oe=D;if(oe.setTransform(pe,0,0,pe,0,0),oe.clearRect(0,0,ae,fe),!N||!f.hasNode(N))return;oe.globalAlpha=.7,oe.fillStyle=v.surface,oe.fillRect(0,0,ae,fe),oe.globalAlpha=1,oe.lineCap="round";let F=h.graphToViewport(f.getNodeAttributes(N));for(let de of d.get(N)||[]){let ce=u.get(de);if(!ce)continue;let ve=ce.source===N?ce.target:ce.source;if(!f.hasNode(ve))continue;let xe=h.graphToViewport(f.getNodeAttributes(ve)),Ce=c.get(de);oe.beginPath(),oe.moveTo(F.x,F.y),oe.lineTo(xe.x,xe.y),oe.strokeStyle=Ce?.kind==="evidence"?v.edgeEvidence:v.edgeStrong,oe.lineWidth=1.8,oe.setLineDash(Ce?.kind==="evidence"?[4,4]:[]),oe.stroke()}oe.setLineDash([]);let ne=[...l.get(N)||[]],Z=new Set([N,...ne.slice(0,18)]),K=[],ge=(de,ce)=>{if(!f.hasNode(de))return;let ve=s.get(de);if(!ve)return;let xe=h.graphToViewport(f.getNodeAttributes(de)),Ce=Fr(ve)*(ce?1.35:1);if(oe.beginPath(),oe.arc(xe.x,xe.y,Ce,0,Math.PI*2),oe.fillStyle=Dt(ve,v),oe.fill(),oe.lineWidth=ce?2.4:1.2,oe.strokeStyle=ce?v.selection:v.surfaceStrong,oe.stroke(),!Z.has(de))return;oe.font='12px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',oe.textBaseline="middle";let Me=oe.measureText(ve.label).width+8,me=18,we=xe.x+Ce+4;we+Me>ae-4&&(we=xe.x-Ce-4-Me),we<4&&(we=Math.max(4,Math.min(ae-Me-4,xe.x-Me/2)));let Le=Math.max(me/2+4,Math.min(fe-me/2-4,xe.y));oe.fillStyle=v.backdrop,oe.beginPath(),oe.roundRect(we,Le-me/2,Me,me,5),oe.fill(),oe.fillStyle=v.label,oe.fillText(ve.label,we+4,Le),K.push({x:we,y:Le-me/2,width:Me,height:me})};for(let de of ne)ge(de,!1);ge(N,!0)},M=()=>{!T||P||y||(P=requestAnimationFrame(B))},W=N=>{if(y||!h)return;let ae=new Set,fe=new Set;if(N&&f.hasNode(N)){ae.add(N);for(let Z of l.get(N)||[])ae.add(Z);for(let Z of d.get(N)||[])fe.add(Z)}let pe=[...x].filter(Z=>!ae.has(Z)),oe=[...ae].filter(Z=>!x.has(Z)),F=[...S].filter(Z=>!fe.has(Z)),ne=[...fe].filter(Z=>!S.has(Z));pe.length&&h.setNodesState(pe,{isHighlighted:!1}),oe.length&&h.setNodesState(oe,{isHighlighted:!0}),F.length&&h.setEdgesState(F,{isHighlighted:!1}),ne.length&&h.setEdgesState(ne,{isHighlighted:!0}),x=ae,S=fe},H=N=>{y||(p=N?.ratio??R.ratio??p,T&&(g||m)&&M(),o.onCamera?.({x:R.x,y:R.y,ratio:R.ratio,angle:R.angle}))};R.on("updated",H);let Y=({node:N})=>{g=N,o.onHover?.(N),T?M():W(N)},ee=()=>{g=null,o.onHover?.(null),T?M():W(m)},he=({node:N})=>o.onSelect?.(N),J=({node:N})=>o.onFocus?.(N),ue=()=>o.onSelect?.(null);h.on("enterNode",Y),h.on("leaveNode",ee),h.on("clickNode",he),h.on("doubleClickNode",J),h.on("clickStage",ue),h.on("webglContextLost",()=>o.onError?.(new Error("webgl_context_lost"))),C&&(C.className="graph-highlight-overlay",C.setAttribute("aria-hidden","true"),n.appendChild(C));let Re=0,le=null,Ne=N=>{if(!T||y||N.pointerType!=="mouse"||N.button!==0||!(N.target instanceof Node)||!n.contains(N.target))return;let ae=n.getBoundingClientRect();N.clientX<ae.left||N.clientY<ae.top||N.clientX>ae.right||N.clientY>ae.bottom||(le={pointerId:N.pointerId,startX:N.clientX,startY:N.clientY,camera:h.getCamera().getState(),moved:!1})},b=N=>{le&&N.pointerId===le.pointerId&&(le=null)},We=N=>{if(!T||y)return;if(le&&N.pointerId===le.pointerId&&N.buttons!==0){N.stopImmediatePropagation();let de=N.clientX-le.startX,ce=N.clientY-le.startY;if(!le.moved&&Math.hypot(de,ce)>3&&(le.moved=!0),!le.moved)return;N.preventDefault();let ve=h.getGraphToViewportRatio()||1;h.getCamera().setState({x:le.camera.x-de/ve,y:le.camera.y-ce/ve,ratio:le.camera.ratio,angle:le.camera.angle||0}),M();return}if(N.buttons!==0)return;let ae=n.getBoundingClientRect(),fe=N.clientX-ae.left,pe=N.clientY-ae.top;if(fe<0||pe<0||fe>ae.width||pe>ae.height)return;N.stopImmediatePropagation();let oe=performance.now();if(oe-Re<50)return;Re=oe;let F;try{F=h.viewportToGraph({x:fe,y:pe})}catch{return}let Z=13/(h.getGraphToViewportRatio()||1),K=null,ge=Z*Z;f.forEachNode((de,ce)=>{let ve=ce.x-F.x,xe=ce.y-F.y,Ce=ve*ve+xe*xe;Ce<ge&&(ge=Ce,K=de)}),K!==g&&(g=K,o.onHover?.(K),M())},Oe=()=>{!T||y||!g||(g=null,o.onHover?.(null),M())};return T&&(document.addEventListener("pointerdown",Ne,!0),document.addEventListener("pointerup",b,!0),document.addEventListener("pointercancel",b,!0),document.addEventListener("pointermove",We,!0),n.addEventListener("pointerleave",Oe)),R.setState({...hn}),requestAnimationFrame(()=>{y||o.onReady?.()}),{mode:"sigma",getCameraState(){let N=R.getState();return{x:N.x,y:N.y,ratio:N.ratio,angle:N.angle}},setCameraState(N,{animate:ae=!1}={}){let fe={x:Number.isFinite(N?.x)?N.x:hn.x,y:Number.isFinite(N?.y)?N.y:hn.y,ratio:Pr(Number(N?.ratio)||hn.ratio,.18,8)};ae?R.animate(fe,{duration:220}):R.setState(fe)},zoomBy(N){let ae=Pr(R.ratio/N,.18,8);R.animate({ratio:ae},{duration:180})},fit(){R.animate({...hn,ratio:1},{duration:220})},reset(){R.animate({...hn,ratio:1},{duration:220})},focusNode(N){let ae=f.hasNode(N)?f.getNodeAttributes(N):null;ae&&R.animate({x:ae.x,y:ae.y,ratio:Pr(Math.min(R.ratio,.86),.18,8)},{duration:240})},setSelected(N){m=N||null,T?M():g||W(m)},setHovered(N){g=N||null,T?M():W(g||m)},updatePositions(N){y||f.updateEachNodeAttributes((ae,fe)=>{let pe=N.get(ae);return pe?{...fe,x:pe.x,y:pe.y}:fe},{attributes:["x","y"]})},applyTheme(N){v=N,f.updateEachNodeAttributes((ae,fe)=>{let pe=s.get(ae);return pe?{...fe,color:Dt(pe,v)}:fe}),h.refresh(),M()},resize(){y||(h.resize(),M())},getDisplayedLabelCount(){try{return h.getNodeDisplayedLabels().size}catch{return 0}},dispose(){y||(y=!0,P&&cancelAnimationFrame(P),T&&(document.removeEventListener("pointerdown",Ne,!0),document.removeEventListener("pointerup",b,!0),document.removeEventListener("pointercancel",b,!0),document.removeEventListener("pointermove",We,!0),n.removeEventListener("pointerleave",Oe)),R.off("updated",H),h.off("enterNode",Y),h.off("leaveNode",ee),h.off("clickNode",he),h.off("doubleClickNode",J),h.off("clickStage",ue),h.kill(),h=null,n.replaceChildren())}}}var Ls=Object.freeze({x:.5,y:.5,ratio:1,angle:0}),Pa=150,zh={1:"1 跳",2:"2 跳",3:"3 跳"},Fa=null;function Bh(){return Fa||(Fa=new Promise((a,n)=>{if(document.querySelector('link[data-callerwiki-graph-style="1"]')){a();return}let e=document.createElement("link");e.rel="stylesheet",e.href="/assets/graph.css",e.dataset.callerwikiGraphStyle="1",e.addEventListener("load",()=>a(),{once:!0}),e.addEventListener("error",()=>n(new Error("图谱样式加载失败")),{once:!0}),document.head.appendChild(e)}),Fa)}function Ot(a){return String(a??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase()}function Wh(a){let n=2166136261;for(let t=0;t<a.length;t+=1)n^=a.charCodeAt(t),n=Math.imul(n,16777619);return n>>>0}function Ps(a){let n=Wh(a),t=n%3600/3600*Math.PI*2,e=.12+(n>>>8)%1e3/1e3*.32;return{x:.5+Math.cos(t)*e,y:.5+Math.sin(t)*e}}function Is(a){let n=new Map,t=2.399963229728653;for(let e=0;e<a.length;e+=1){let r=a.length<=1?0:Math.sqrt((e+1)/a.length)*.4,i=e*t;n.set(a[e].id,{x:.5+Math.cos(i)*r,y:.5+Math.sin(i)*r})}return n}function Oh(a,n){let t=new Map;if(!a.length)return t;let e=1/0,r=-1/0,i=1/0,o=-1/0,s=0;for(let c=0;c<a.length;c+=1){let f=n[c*2],h=n[c*2+1];!Number.isFinite(f)||!Number.isFinite(h)||(s+=1,f<e&&(e=f),f>r&&(r=f),h<i&&(i=h),h>o&&(o=h))}if(s===0)return Is(a.map(c=>({id:c})));let l=Math.max(r-e,o-i),d=(e+r)/2,u=(i+o)/2;for(let c=0;c<a.length;c+=1){let f=n[c*2],h=n[c*2+1];l<1e-9||!Number.isFinite(f)||!Number.isFinite(h)?t.set(a[c],{x:.5,y:.5}):t.set(a[c],{x:.5+(f-d)/l*.94,y:.5+(h-u)/l*.94})}return t}function ie(a,n="",t=""){let e=document.createElement(a);return n&&(e.className=n),t!==""&&(e.textContent=t),e}function Fs(a){return a.kind==="document"?mn[a.docType]||a.docType||"文档":mn[a.kind]||a.kind}var Uh=`
  <div class="graph-shell" data-scope="documents" data-renderer="pending" data-layout="idle">
    <header class="graph-header">
      <div class="graph-tabs" role="tablist" aria-label="图谱类型">
        <button class="graph-tab" id="graph-tab-documents" type="button" role="tab" data-graph-tab="documents" aria-selected="true" aria-controls="graph-stage">文档图谱</button>
        <button class="graph-tab" id="graph-tab-knowledge" type="button" role="tab" data-graph-tab="knowledge" aria-selected="false" aria-controls="graph-stage">AI 知识图谱</button>
      </div>
      <div class="graph-header-chips">
        <button class="graph-chip graph-diag-chip" id="graph-diag" type="button" hidden></button>
        <span class="chip graph-count-chip" id="graph-count" role="status" aria-live="polite">…</span>
      </div>
    </header>
    <div class="graph-toolbar">
      <form class="graph-search" id="graph-search-form" role="search">
        <label class="sr-only" for="graph-search-input">搜索并聚焦节点</label>
        <input id="graph-search-input" type="search" placeholder="搜索并聚焦…" autocomplete="off" spellcheck="false" />
        <button class="graph-icon-button graph-search-submit" type="submit" aria-label="聚焦搜索结果" title="聚焦">⌖</button>
      </form>
      <select id="graph-folder" class="graph-select" aria-label="文件夹筛选"></select>
      <select id="graph-type" class="graph-select" aria-label="类型筛选"></select>
      <select id="graph-depth" class="graph-select" aria-label="局部深度" hidden></select>
      <div class="graph-tools" role="group" aria-label="图谱工具">
        <button class="graph-tool" id="graph-back" type="button" title="返回上一个图谱视图" hidden>返回</button>
        <button class="graph-tool" id="graph-large" type="button" aria-pressed="false" title="大图模式：最多 5000 节点 / 15000 关系">大图</button>
        <button class="graph-tool" id="graph-relayout" type="button" title="重新布局" aria-label="重新布局">布局</button>
        <span class="graph-tool-sep" aria-hidden="true"></span>
        <button class="graph-icon-button" id="graph-zoom-in" type="button" title="放大" aria-label="放大">＋</button>
        <button class="graph-icon-button" id="graph-zoom-out" type="button" title="缩小" aria-label="缩小">－</button>
        <button class="graph-icon-button graph-icon-text" id="graph-fit" type="button" title="适配全部节点" aria-label="适配全部节点">适配</button>
        <button class="graph-icon-button graph-icon-text" id="graph-reset" type="button" title="重置视图" aria-label="重置视图">重置</button>
        <span class="graph-tool-sep" aria-hidden="true"></span>
        <button class="graph-tool" id="graph-list-toggle" type="button" aria-expanded="false" aria-controls="graph-list-panel">列表</button>
      </div>
    </div>
    <div class="graph-stage" id="graph-stage" role="tabpanel" aria-labelledby="graph-tab-documents">
      <div class="graph-viewport" id="graph-viewport"></div>
      <div class="graph-status" id="graph-status" role="status" aria-live="polite" hidden></div>
      <div class="graph-legend" id="graph-legend" aria-label="图例"></div>
      <div class="graph-empty" id="graph-empty" hidden>
        <h2 id="graph-empty-title">没有可显示的节点</h2>
        <button class="button secondary small" id="graph-empty-action" type="button">刷新</button>
      </div>
      <aside class="graph-panel graph-list-panel" id="graph-list-panel" aria-label="节点列表" hidden>
        <div class="graph-panel-head">
          <h2>节点</h2>
          <span class="chip" id="graph-list-count"></span>
          <button class="graph-icon-button graph-panel-close" id="graph-list-close" type="button" aria-label="关闭节点列表">×</button>
        </div>
        <div class="graph-list-body" id="graph-list"></div>
        <button class="button secondary small graph-list-more" id="graph-list-more" type="button" hidden>加载更多</button>
      </aside>
      <aside class="graph-panel graph-detail-panel" id="graph-detail-panel" aria-label="节点详情" hidden>
        <div class="graph-panel-head">
          <span class="chip" id="graph-detail-kind"></span>
          <h2 id="graph-detail-title"></h2>
          <button class="graph-icon-button graph-panel-close" id="graph-detail-close" type="button" aria-label="关闭节点详情">×</button>
        </div>
        <div class="graph-detail-body" id="graph-detail-body"></div>
      </aside>
    </div>
  </div>`;async function lg(a){let n=a.container,t=new AbortController,e=!1,r=[],i=()=>{for(let w of r.splice(0))w()},o="callerwiki-graph:start";try{performance.mark(o)}catch{o=""}if(await Bh(),e||!location.hash.startsWith("#/graph"))return{dispose(){}};let s=new Set(a.capabilities||[]),l=w=>s.has(w),d=a.query instanceof URLSearchParams?a.query:new URLSearchParams,u=Ma(d,a.currentDocId||null);u.scope==="documents"&&!l("docs:read")&&l("knowledge:read")&&(u.scope="knowledge",u.focus=null,u.depth=0,u.folder=null,u.type=null),document.body.classList.add("graph-mode"),n.innerHTML=Uh;let c=n.querySelector(".graph-shell"),f=n.querySelector("#graph-stage"),h=n.querySelector("#graph-viewport"),v=n.querySelector("#graph-count"),g=n.querySelector("#graph-diag"),m=n.querySelector("#graph-status"),p=n.querySelector("#graph-legend"),y=n.querySelector("#graph-empty"),x=n.querySelector("#graph-empty-title"),S=n.querySelector("#graph-empty-action"),_=[...n.querySelectorAll("[data-graph-tab]")],T=n.querySelector("#graph-search-form"),C=n.querySelector("#graph-search-input"),D=n.querySelector("#graph-folder"),P=n.querySelector("#graph-type"),k=n.querySelector("#graph-depth"),I=n.querySelector("#graph-back"),L=n.querySelector("#graph-large"),G=n.querySelector("#graph-relayout"),A=n.querySelector("#graph-zoom-in"),R=n.querySelector("#graph-zoom-out"),z=n.querySelector("#graph-fit"),B=n.querySelector("#graph-reset"),M=n.querySelector("#graph-list-toggle"),W=n.querySelector("#graph-list-panel"),H=n.querySelector("#graph-list"),Y=n.querySelector("#graph-list-count"),ee=n.querySelector("#graph-list-more"),he=n.querySelector("#graph-list-close"),J=n.querySelector("#graph-detail-panel"),ue=n.querySelector("#graph-detail-kind"),Re=n.querySelector("#graph-detail-title"),le=n.querySelector("#graph-detail-body"),Ne=n.querySelector("#graph-detail-close"),b={...u,searchDraft:u.q||"",data:null,nodeMap:new Map,neighborMap:new Map,neighborEdges:new Map,positions:new Map,palette:Ga(),renderer:null,forceCanvas:!1,loadSeq:0,selectedId:null,hoveredId:null,detailOpen:!1,listOpen:!1,listLimit:Pa,layoutState:"idle",layoutProgress:0,loading:!1,error:null,canGoBack:!1,pendingSelectId:null,pendingCamera:null,pendingKeepPositions:!1,detailToken:0,detailCache:new Map,ready:!1,interactiveMarked:!1,statusTimer:0,persistTimer:0,workerUnavailable:!1,disposed:!1},We=()=>window.matchMedia("(max-width: 760px)").matches,Oe=()=>Na(b);function N(w,{tone:U="",hideAfter:O=0}={}){if(b.statusTimer&&(clearTimeout(b.statusTimer),b.statusTimer=0),!w){m.hidden=!0,m.textContent="",m.dataset.tone="";return}m.hidden=!1,m.textContent=w,m.dataset.tone=U,O>0&&(b.statusTimer=window.setTimeout(()=>{b.statusTimer=0,b.layoutState!=="running"&&N("")},O))}function ae(){return b.renderer?.getCameraState()||b.pendingCamera||{...Ls}}function fe(){if(b.persistTimer&&(clearTimeout(b.persistTimer),b.persistTimer=0),b.disposed||!location.hash.startsWith("#/graph"))return;let w=Oe();try{history.replaceState({...history.state||{},graph:!0,graphQuery:w,graphCamera:ae()},"",`#/graph?${w}`)}catch{}}function pe(){b.disposed||(b.persistTimer&&clearTimeout(b.persistTimer),b.persistTimer=window.setTimeout(()=>{b.persistTimer=0,fe()},180))}function oe(){if(!b.interactiveMarked){b.interactiveMarked=!0,b.ready=!0,c.dataset.ready="1";try{performance.mark("callerwiki-graph:interactive"),o&&performance.measure("callerwiki-graph:first-interactive",o,"callerwiki-graph:interactive")}catch{}}}function F(w){let U=new Map(w.nodes.map(Q=>[Q.id,Q])),O=new Map,$=new Map,j=(Q,Te)=>{let Ee=O.get(Q)??new Set;Ee.add(Te),O.set(Q,Ee)};for(let Q of w.edges){j(Q.source,Q.target),j(Q.target,Q.source);for(let[Te,Ee,Pe]of[[Q.source,Q.target,"out"],[Q.target,Q.source,"in"]]){let qe=$.get(Te)??[];qe.push({edge:Q,neighborId:Ee,direction:Pe}),$.set(Te,qe)}}return{nodeMap:U,neighborMap:O,neighborEdges:$}}function ne({keepPositions:w}){let U=b.data.nodes;if(!w||b.positions.size===0)return Is(U);let O=new Map;for(let $ of U){let j=b.positions.get($.id);if(j){O.set($.id,j);continue}let Q=[...b.neighborMap.get($.id)||[]].map(Te=>b.positions.get(Te)).filter(Boolean);if(Q.length>0){let Te=Q.reduce((Pe,qe)=>({x:Pe.x+qe.x,y:Pe.y+qe.y}),{x:0,y:0}),Ee=Ps($.id);O.set($.id,{x:Te.x/Q.length+(Ee.x-.5)*.1,y:Te.y/Q.length+(Ee.y-.5)*.1})}else O.set($.id,Ps($.id))}return O}let Z=Kr({onState(w){b.layoutState=w,c.dataset.layout=w,w==="running"?N(`布局中 ${Math.round(b.layoutProgress*100)}%`):w==="failed"?N("布局失败",{tone:"warn",hideAfter:2600}):(w==="cancelled"||w==="done"||w==="idle")&&K()},onPositions(w,U){b.disposed||(b.positions=Oh(w,U),b.renderer?.updatePositions(b.positions))},onProgress(w){b.layoutProgress=w.progress||0,b.layoutState==="running"&&N(`布局中 ${Math.round(b.layoutProgress*100)}%`)},onDone(){if(!b.disposed){try{performance.mark("callerwiki-graph:layout-settled")}catch{}i(),K()}},onError(){b.disposed||K()},onUnavailable(){b.workerUnavailable=!0,K(),i()}});function K(){if(b.loading){N("载入中");return}if(b.error){N("图谱不可用",{tone:"danger"});return}if(b.layoutState!=="running"){if(!b.renderer){N(b.data?"列表模式":"",{tone:"warn"});return}if(b.renderer.mode==="canvas"){N(b.workerUnavailable?"Canvas · 静态":"Canvas",{tone:"canvas"});return}N(b.workerUnavailable?"静态布局":"")}}function ge(){for(let U of _){let O=U.dataset.graphTab===b.scope;U.classList.toggle("active",O),U.setAttribute("aria-selected",String(O)),U.tabIndex=O?0:-1,U.disabled=U.dataset.graphTab==="documents"&&!l("docs:read")||U.dataset.graphTab==="knowledge"&&!l("knowledge:read")}let w=n.querySelector(`#graph-tab-${b.scope}`);w&&f.setAttribute("aria-labelledby",w.id)}function de(){p.replaceChildren();let w=b.scope==="documents"?["note","manual","reference","meeting"]:["fact","manual","relation","source"];for(let U of w){let O=ie("span","graph-legend-item"),$=ie("span","graph-dot");$.dataset.kind=U,O.append($,ie("span","",mn[U]||U)),p.appendChild(O)}for(let U of b.scope==="documents"?["wiki","markdown","relative"]:["relation","evidence"]){let O=ie("span","graph-legend-item"),$=ie("span","graph-line");$.dataset.kind=U,O.append($,ie("span","",za[U]||U)),p.appendChild(O)}}function ce(){let w=b.folder||"",U=new Set;if(b.scope==="documents"&&Array.isArray(a.docs))for(let j of a.docs){let Q=String(j.path||"").replace(/^vault\//,"").replace(/\\/g,"/"),Te=Q.includes("/")?Q.slice(0,Q.lastIndexOf("/")):"";U.add(Te.toLowerCase())}if(b.data?.scope==="documents")for(let j of b.data.nodes)j.folder!==void 0&&U.add(String(j.folder).toLowerCase());w&&U.add(w.toLowerCase());let O=[...U].filter(Boolean).sort((j,Q)=>j.localeCompare(Q,"zh-CN"));D.replaceChildren();let $=ie("option","","全部文件夹");$.value="",D.appendChild($);for(let j of O){let Q=ie("option","",j);Q.value=j,D.appendChild(Q)}D.value=w,D.hidden=b.scope!=="documents"}function ve(){let w=b.scope==="documents"?["note","manual","reference","meeting"]:["fact","manual","relation"];P.replaceChildren();let U=ie("option","",b.scope==="documents"?"全部类型":"全部知识类型");U.value="",P.appendChild(U);for(let O of w){let $=ie("option","",mn[O]||O);$.value=O,P.appendChild($)}b.type&&!w.includes(b.type)&&(b.type=null),P.value=b.type||""}function xe(){if(b.loading||!b.data){v.textContent="…",v.classList.remove("is-truncated"),v.removeAttribute("title"),g.hidden=!0;return}let{summary:w,page:U}=b.data,O=w.truncatedNodes>0||w.truncatedEdges>0||U.hasMore;v.textContent=`${b.data.nodes.length} 节点 · ${b.data.edges.length} 关系${O?" · 截断":""}`,v.classList.toggle("is-truncated",O),v.title=O?`可用 ${w.eligibleNodes} 节点 / ${w.eligibleEdges} 关系；本次选择 ${w.selectedNodes} 节点 / ${w.selectedEdges} 关系`:`${w.eligibleNodes} 节点 / ${w.eligibleEdges} 关系`;let $=w.unresolvedLinks||0,j=w.ambiguousLinks||0;b.scope==="documents"&&($>0||j>0)?(g.hidden=!1,g.textContent=`未解析 ${$+j}`,g.title=`未找到 ${$} · 歧义 ${j}`):g.hidden=!0}function Ce(){c.dataset.scope=b.scope,c.dataset.focus=b.focus||"",c.dataset.renderer=b.renderer?.mode||(b.loading?"pending":"list"),ge(),de(),ce(),ve(),k.replaceChildren();for(let U of[1,2,3]){let O=ie("option","",zh[U]);O.value=String(U),k.appendChild(O)}k.value=String(b.depth||1),k.hidden=!b.focus,ke(),L.setAttribute("aria-pressed",String(b.large)),L.classList.toggle("active",b.large),I.hidden=!b.canGoBack,M.setAttribute("aria-expanded",String(b.listOpen)),M.classList.toggle("active",b.listOpen),J.hidden=!(b.detailOpen&&b.selectedId),W.hidden=!b.listOpen;let w=!!b.renderer;A.disabled=!w,R.disabled=!w,z.disabled=!w,B.disabled=!w,G.disabled=!b.data||b.data.nodes.length===0,xe(),fn()}function ke(){C.value!==b.searchDraft&&(C.value=b.searchDraft)}function Me(){}function me(w,U,O){x.textContent=w,S.textContent=U,S.onclick=()=>{b.disposed||O()},y.hidden=!1}function we(){y.hidden=!0,S.onclick=null}function Le(){if(b.renderer){try{b.renderer.dispose()}catch{}b.renderer=null}h.replaceChildren()}function Ve(){Le();let w={container:h,nodes:b.data.nodes,edges:b.data.edges,positions:b.positions,palette:b.palette,callbacks:{onSelect(O){At(O)},onHover(O){b.hoveredId=O},onFocus(O){gn(O,{select:!1})},onCamera(){pe()},onReady(){oe()},onError(O){O?.message==="webgl_context_lost"&&!b.disposed&&(b.forceCanvas=!0,Ve())}}},U=null;if(b.forceCanvas||(U=ks(w)),!U)try{U=Qr(w)}catch{U=null}if(b.renderer=U,!U){b.listOpen||(b.listOpen=!0),K();return}U.setSelected(b.selectedId),b.pendingCamera?(U.setCameraState(b.pendingCamera,{animate:!1}),b.pendingCamera=null):U.setCameraState(Ls,{animate:!1}),c.dataset.renderer=U.mode}function ut(){if(Z.cancel(),!b.data||b.data.nodes.length===0){K(),i();return}let w=b.data.nodes.map(j=>j.id),U=new Map(w.map((j,Q)=>[j,Q])),O=b.data.edges.map(j=>[U.get(j.source),U.get(j.target)]).filter(([j,Q])=>Number.isInteger(j)&&Number.isInteger(Q)),$=new Float32Array(w.length*2);for(let j=0;j<w.length;j+=1){let Q=b.positions.get(w[j])||{x:.5,y:.5};$[j*2]=Q.x,$[j*2+1]=Q.y}b.layoutProgress=0,Z.start({ids:w,nodes:w,edges:O,positions:$})}async function it({keepPositions:w=!1,cameraState:U=null}={}){if(b.disposed)return;let O=++b.loadSeq;b.loading=!0,b.error=null,b.ready=!1,Z.cancel(),K(),we(),xe(),c.setAttribute("aria-busy","true");try{let $=await Yr(a.request,b,t.signal);if(b.disposed||O!==b.loadSeq)return;let j=b.pendingCamera||U||(b.renderer?b.renderer.getCameraState():null);b.data=$,b.listLimit=Pa;let Q=F($);b.nodeMap=Q.nodeMap,b.neighborMap=Q.neighborMap,b.neighborEdges=Q.neighborEdges,b.positions=ne({keepPositions:w}),b.detailCache.clear(),b.loading=!1,c.removeAttribute("aria-busy"),b.pendingCamera=U||(w?j:null),b.pendingSelectId&&b.nodeMap.has(b.pendingSelectId)?(b.selectedId=b.pendingSelectId,b.detailOpen=!0):(!b.selectedId||!b.nodeMap.has(b.selectedId))&&(b.selectedId=null,b.detailOpen=!1),b.pendingSelectId=null,b.data.nodes.length===0?(Le(),we(),!!(b.focus||b.folder||b.type||b.q)?me("没有匹配的节点","清除筛选",()=>$s()):me(b.scope==="knowledge"?"还没有已发布知识":"还没有可读文档","刷新",()=>{it()}),i()):(we(),Ve()),Ce(),b.selectedId?Nr(b.nodeMap.get(b.selectedId)):Ut(),b.data.nodes.length>0&&ut(),fe(),ot()}catch($){if(b.disposed||O!==b.loadSeq||(b.loading=!1,c.removeAttribute("aria-busy"),$?.name==="AbortError"))return;b.error=$,b.data=null,b.nodeMap=new Map,b.neighborMap=new Map,b.neighborEdges=new Map,Le(),K(),Ce(),me($?.message?String($.message):"图谱载入失败","重试",()=>{it({keepPositions:!1})}),i()}}function ot(){b.renderer||oe()}function Ut(){b.detailToken+=1,le.replaceChildren(),ue.textContent="",Re.textContent=""}function wt(){J.hidden=!(b.detailOpen&&b.selectedId),W.hidden=!b.listOpen,M.setAttribute("aria-expanded",String(b.listOpen)),M.classList.toggle("active",b.listOpen)}function At(w,{center:U=!1,fromList:O=!1}={}){if(b.disposed)return;if(!w){b.selectedId=null,b.detailOpen=!1,b.renderer?.setSelected(null),Ut(),wt();return}let $=b.nodeMap.get(w);$&&(O&&We()&&(b.listOpen=!1),b.selectedId=w,b.detailOpen=!0,b.renderer?.setSelected(w),Nr($),wt(),fn(),U&&b.renderer?.focusNode(w))}function Ir(w,U){let O=ie("div","chip-row graph-chip-row");for(let $ of U.filter(Boolean))O.appendChild(ie("span","chip",$));O.childElementCount>0&&w.appendChild(O)}function Ns(w){let U=b.neighborEdges.get(w)||[],O={relation:0,wiki:1,markdown:2,relative:3,evidence:4};return[...U].sort(($,j)=>{let Q=(O[$.edge.kind]??9)-(O[j.edge.kind]??9);return Q!==0?Q:(b.nodeMap.get($.neighborId)?.title||"").localeCompare(b.nodeMap.get(j.neighborId)?.title||"","zh-CN")})}function Ms(w,U){let O=Ns(U.id),$=ie("section","graph-detail-section"),j=ie("h3","","相邻节点");if(j.appendChild(ie("span","chip",String(O.length))),$.appendChild(j),O.length===0){$.appendChild(ie("div","graph-detail-empty","暂无关联")),w.appendChild($);return}let Q=ie("div","graph-neighbor-list");for(let Te of O.slice(0,12)){let Ee=b.nodeMap.get(Te.neighborId);if(!Ee)continue;let Pe=ie("button","graph-neighbor");Pe.type="button";let qe=ie("span","graph-dot");qe.dataset.kind=Wn(Ee);let He=ie("span","graph-neighbor-copy");He.appendChild(ie("strong","",Ee.title));let Ia=Te.direction==="out"?"→":"←";He.appendChild(ie("small","",`${Ia} ${za[Te.edge.kind]||Te.edge.kind}`)),Pe.append(qe,He),Pe.addEventListener("click",()=>{At(Ee.id,{center:!0})}),Q.appendChild(Pe)}$.appendChild(Q),O.length>12&&$.appendChild(ie("span","graph-detail-more",`另 ${O.length-12} 条`)),w.appendChild($)}function Gs(w,U){if(!b.data||b.scope!=="documents")return;let O=b.data.diagnostics.unresolved.filter(Ee=>Ee.sourceId===U.id),$=b.data.diagnostics.ambiguous.filter(Ee=>Ee.sourceId===U.id);if(O.length===0&&$.length===0)return;let j=ie("section","graph-detail-section"),Q=ie("h3","","未解析链接");Q.appendChild(ie("span","chip warn",String(O.length+$.length))),j.appendChild(Q);let Te=ie("div","graph-diagnostic-list");for(let[Ee,Pe]of[...O,...$].entries()){let qe=ie("div","graph-diagnostic-row"),He=ie("span","graph-diagnostic-target",Pe.target||(Pe.reason==="ambiguous"?"同名链接":`未解析链接 ${Ee+1}`)),Ia=ie("span",`chip ${Pe.reason==="ambiguous"?"accent":"warn"}`,Pe.reason==="ambiguous"?`歧义 ${Pe.candidates?.length||0}`:"未找到");qe.append(He,Ia),Te.appendChild(qe)}j.appendChild(Te),w.appendChild(j)}function zs(w){let U=ie("section","graph-detail-section"),O=ie("h3","","来源证据");O.appendChild(ie("span","chip",String(w.length))),U.appendChild(O);let $=ie("div","graph-evidence-list");for(let j of w){let Q=ie("div","graph-evidence"),Te=ie("div","graph-evidence-head");Te.appendChild(ie("span",`chip ${j.sourceState==="current"?"teal":"warn"}`,j.sourceState==="current"?"当前":j.sourceState));let Ee=ie("code","",j.locator);if(Te.appendChild(Ee),Q.appendChild(Te),Q.appendChild(ie("p","",j.excerpt)),l("docs:read")&&a.openDoc){let Pe=ie("button","button secondary small","查看原文");Pe.type="button",Pe.addEventListener("click",()=>{fe(),a.openDoc(j.docId,j.revision)}),Q.appendChild(Pe)}$.appendChild(Q)}return U.appendChild($),U}async function Bs(w){if(b.detailCache.has(w))return b.detailCache.get(w);let U=a.request(`/api/items/${encodeURIComponent(w)}`);b.detailCache.set(w,U);try{return await U}catch(O){throw b.detailCache.delete(w),O}}function Nr(w){if(!w){Ut();return}let U=++b.detailToken;ue.textContent=Fs(w),Re.textContent=w.title,le.replaceChildren(),Ir(le,[w.kind==="document"||w.kind==="source"?w.folder||"根目录":w.key,w.kind==="document"?`r${w.revision}`:w.kind==="source"?w.path||w.docId:`v${w.currentVersion}`,w.kind==="source"?"来源":""]),w.statement&&le.appendChild(ie("p","graph-detail-statement",w.statement)),w.appliesTo&&Object.keys(w.appliesTo).length>0&&Ir(le,Object.entries(w.appliesTo).map(([$,j])=>`${$}=${j}`));let O=ie("div","graph-detail-actions");if((w.kind==="document"||w.kind==="source")&&w.docId&&l("docs:read")&&a.openDoc){let $=ie("button","button small","打开文档");$.type="button",$.addEventListener("click",()=>{fe(),a.openDoc(w.docId)}),O.appendChild($)}if((w.kind==="fact"||w.kind==="manual"||w.kind==="relation")&&w.itemId&&a.openKnowledge){let $=ie("button","button small","打开知识");$.type="button",$.addEventListener("click",()=>{a.openKnowledge(w.itemId)}),O.appendChild($)}if(b.focus===w.id&&w.kind!=="source"){if(b.depth<3){let $=ie("button","button secondary small","深一度");$.type="button",$.addEventListener("click",()=>Hs()),O.appendChild($)}}else if(w.kind!=="source"){let $=ie("button","button secondary small","聚焦此节点");$.type="button",$.addEventListener("click",()=>gn(w.id,{select:!0})),O.appendChild($)}if(O.childElementCount>0&&le.appendChild(O),Ms(le,w),Gs(le,w),w.kind==="fact"||w.kind==="manual"||w.kind==="relation"){let $=ie("div","graph-evidence-host");le.appendChild($),Bs(w.itemId).then(j=>{b.disposed||U!==b.detailToken||b.selectedId!==w.id||j?.status==="published"&&Array.isArray(j.evidence)&&$.replaceChildren(zs(j.evidence))},()=>{b.disposed||U!==b.detailToken||b.selectedId!==w.id||$.replaceChildren(ie("span","chip warn","证据不可用"))})}le.scrollTop=0,wt()}function Ws(w,U){return U?[w.title,w.label,w.key,w.path,w.docId,w.itemId,w.statement,w.kind,w.docType].filter(Boolean).join(" ").normalize("NFKC").toLowerCase().includes(U):!0}function fn(){if(!W||W.hidden)return;let w=b.data?.nodes||[],U=Ot(b.searchDraft),O=w.filter(j=>Ws(j,U)),$=O.slice(0,b.listLimit);H.replaceChildren();for(let j of $){let Q=ie("button",`graph-list-row${j.id===b.selectedId?" active":""}`);Q.type="button",Q.dataset.nodeId=j.id;let Te=ie("span","graph-dot");Te.dataset.kind=Wn(j);let Ee=ie("span","graph-list-copy");Ee.appendChild(ie("strong","",j.title));let Pe=j.kind==="document"||j.kind==="source"?j.path||j.folder||j.docId:`${Fs(j)} · ${j.key}`;Ee.appendChild(ie("small","",Pe)),Q.append(Te,Ee,ie("span","graph-list-degree",String(j.degree||0))),H.appendChild(Q)}Y.textContent=U?`${O.length} / ${w.length}`:String(w.length),ee.hidden=$.length>=O.length,ee.textContent="加载更多",O.length===0&&w.length>0&&H.appendChild(ie("div","graph-detail-empty","没有匹配的节点"))}function Mr(){b.listOpen=!0,We()&&(b.detailOpen=!1,b.renderer?.setSelected(b.selectedId)),wt(),fn()}function Gr(){b.listOpen=!1,wt()}function Os(){b.detailOpen=!1,wt()}function Us(w,U){let O=Na(w);U==="push"?(history.pushState({graph:!0,fromGraph:!0,graphQuery:O},"",`#/graph?${O}`),b.canGoBack=!0):U==="replace"&&history.replaceState({...history.state||{},graph:!0,graphQuery:O},"",`#/graph?${O}`)}function ct(w,{historyMode:U="replace",keepPositions:O=!0,cameraState:$=null}={}){(U==="push"||U==="replace")&&fe(),Object.assign(b,{scope:w.scope,focus:w.focus||null,depth:w.focus?w.depth||1:0,folder:w.scope==="documents"&&w.folder||null,type:w.type||null,q:w.q||"",large:!!w.large}),Object.prototype.hasOwnProperty.call(w,"searchDraft")&&(b.searchDraft=String(w.searchDraft??"")),Us(b,U),I.hidden=!b.canGoBack,it({keepPositions:O,cameraState:$})}function zr(w){w!==b.scope&&(w==="documents"&&!l("docs:read")||w==="knowledge"&&!l("knowledge:read")||(b.pendingSelectId=null,ct({scope:w,focus:null,depth:0,folder:null,type:null,q:"",searchDraft:"",large:!1},{historyMode:"push",keepPositions:!1,cameraState:null}),b.pendingCamera=null))}function gn(w,{select:U=!0}={}){let O=b.nodeMap.get(w);if(O){if(b.scope==="knowledge"&&O.kind==="source"){At(w,{center:!0});return}if(w.startsWith(b.scope==="documents"?"doc:":"item:")){if(b.focus===w){U&&At(w,{center:!0});return}b.pendingSelectId=U?w:null,ct({...b,focus:w,depth:1,q:""},{historyMode:"push",keepPositions:!0})}}}function Hs(){!b.focus||b.depth>=3||(b.pendingSelectId=b.selectedId||b.focus,ct({...b,depth:b.depth+1},{historyMode:"push",keepPositions:!0}))}function $s(){b.pendingSelectId=null,ct({...b,focus:null,depth:0,folder:null,type:null,q:"",searchDraft:""},{historyMode:"push",keepPositions:!1,cameraState:null})}function Br(w,U){let O=Ot(U);if(!O)return null;let $=null,j=0;for(let Q of w){if(b.scope==="knowledge"&&Q.kind==="source")continue;let Te=Ot(Q.title),Ee=Ot(Q.key||""),Pe=Ot(Q.path||""),qe=Ot(Q.statement||""),He=0;Te===O?He=120:Ee&&Ee===O?He=110:Te.startsWith(O)?He=90:Ee.startsWith(O)?He=86:Te.includes(O)?He=70:Ee.includes(O)?He=66:Pe.includes(O)?He=50:qe.includes(O)&&(He=30),He>j&&($=Q,j=He)}return $}async function Vs(){let w=Ot(C.value);if(!w){C.focus();return}let U=Br(b.data?.nodes||[],w);if(U){gn(U.id,{select:!0});return}let O=new URLSearchParams;O.set("scope",b.scope),O.set("q",w),O.set("maxNodes","30"),O.set("maxEdges","1"),b.scope==="documents"&&b.folder&&O.set("folder",b.folder),b.type&&O.set("type",b.type);try{let $=await a.request(`/api/graph?${O.toString()}`);if(b.disposed)return;let j=Br($?.nodes||[],w);j?(b.searchDraft=C.value,gn(j.id,{select:!0})):N("未找到",{tone:"warn",hideAfter:2400})}catch{b.disposed||N("搜索失败",{tone:"danger",hideAfter:2600})}}function qs(w){b.searchDraft=w,b.listLimit=Pa,fn()}function Wr(w,{fromHashChange:U=!1}={}){if(b.disposed||!location.hash.startsWith("#/graph"))return;let O=location.hash.replace(/^#\/?/,""),$=O.indexOf("?"),j=new URLSearchParams($>=0?O.slice($+1):""),Q=Ma(j,null);if(U&&b.scope===Q.scope&&b.focus===(Q.focus||null)&&b.depth===(Q.focus?Q.depth||1:0)&&b.folder===(Q.scope==="documents"&&Q.folder||null)&&b.type===(Q.type||null)&&b.q===(Q.q||"")&&b.large===!!Q.large)return;let Te=w.state?.graphCamera||null;b.pendingSelectId=null,b.canGoBack=w.state?.fromGraph===!0,Q.searchDraft=Q.q||"",ct(Q,{historyMode:"none",keepPositions:!1,cameraState:Te})}let Or=w=>Wr(w),Ur=()=>Wr({state:history.state},{fromHashChange:!0}),Hr=w=>{b.disposed||w.key==="Escape"&&(b.listOpen||b.detailOpen)&&(b.listOpen=!1,b.detailOpen=!1,wt())},$r=()=>{document.hidden&&b.layoutState==="running"&&(Z.cancel(),i())},Vr=new MutationObserver(()=>{b.disposed||(b.palette=Ga(),b.renderer?.applyTheme(b.palette))});Vr.observe(document.documentElement,{attributes:!0,attributeFilter:["data-theme"]});let qr=new ResizeObserver(()=>{b.disposed||b.renderer?.resize()});qr.observe(f),window.addEventListener("popstate",Or),window.addEventListener("hashchange",Ur),window.addEventListener("keydown",Hr),document.addEventListener("visibilitychange",$r);for(let w of _)w.addEventListener("click",()=>zr(w.dataset.graphTab));n.querySelector(".graph-tabs").addEventListener("keydown",w=>{if(w.key!=="ArrowLeft"&&w.key!=="ArrowRight")return;let U=_.filter(j=>!j.disabled),O=U.indexOf(document.activeElement);if(O<0)return;w.preventDefault();let $=U[(O+(w.key==="ArrowRight"?1:U.length-1))%U.length];$.focus(),zr($.dataset.graphTab)}),T.addEventListener("submit",w=>{w.preventDefault(),Vs()}),C.addEventListener("input",()=>qs(C.value)),D.addEventListener("change",()=>{b.scope==="documents"&&(b.pendingSelectId=null,ct({...b,folder:D.value||null},{historyMode:"push",keepPositions:!0}))}),P.addEventListener("change",()=>{b.pendingSelectId=null,ct({...b,type:P.value||null},{historyMode:"push",keepPositions:!0})}),k.addEventListener("change",()=>{b.focus&&(b.pendingSelectId=b.selectedId,ct({...b,depth:Number(k.value)||1},{historyMode:"push",keepPositions:!0}))}),I.addEventListener("click",()=>{fe(),history.back()}),L.addEventListener("click",()=>{b.pendingSelectId=null,ct({...b,large:!b.large},{historyMode:"push",keepPositions:!1,cameraState:null})}),G.addEventListener("click",()=>{b.pendingCamera=null,it({keepPositions:!1,cameraState:null})}),A.addEventListener("click",()=>b.renderer?.zoomBy(1.28)),R.addEventListener("click",()=>b.renderer?.zoomBy(.78)),z.addEventListener("click",()=>b.renderer?.fit()),B.addEventListener("click",()=>b.renderer?.reset()),M.addEventListener("click",()=>{b.listOpen?Gr():Mr()}),he.addEventListener("click",Gr),Ne.addEventListener("click",Os),ee.addEventListener("click",()=>{b.listLimit+=Pa,fn()}),H.addEventListener("click",w=>{let U=w.target instanceof Element?w.target.closest("[data-node-id]"):null;U&&At(U.dataset.nodeId,{center:!0,fromList:!0})}),g.addEventListener("click",()=>{if(!b.data)return;let U=[...b.data.diagnostics.unresolved,...b.data.diagnostics.ambiguous].find(O=>b.nodeMap.has(O.sourceId));U&&(Mr(),At(U.sourceId,{center:!0}))});let zn=Oe(),Bn=history.state?.graphQuery===zn&&history.state?.graphCamera?history.state.graphCamera:null;b.canGoBack=history.state?.fromGraph===!0;try{history.replaceState({...history.state||{},graph:!0,graphQuery:zn,fromGraph:history.state?.fromGraph===!0,...Bn?{graphCamera:Bn}:{}},"",`#/graph?${zn}`)}catch{history.replaceState(null,"",`#/graph?${zn}`)}ge(),de(),ce(),ve(),ke(),I.hidden=!b.canGoBack,b.pendingCamera=Bn,K(),xe(),it({keepPositions:!1,cameraState:Bn});let pn={getState(){return{scope:b.scope,focus:b.focus,depth:b.depth,folder:b.folder,type:b.type,q:b.q,large:b.large,selectedId:b.selectedId,renderer:b.renderer?.mode||null,layoutState:b.layoutState,loading:b.loading,ready:b.ready,workerUnavailable:b.workerUnavailable,canGoBack:b.canGoBack,camera:ae(),displayedLabels:b.renderer?.getDisplayedLabelCount?.()??0,data:b.data?{scope:b.data.scope,nodeCount:b.data.nodes.length,edgeCount:b.data.edges.length,nodeIds:b.data.nodes.map(w=>w.id),edgeIds:b.data.edges.map(w=>w.id),summary:b.data.summary,page:b.data.page,limits:b.data.limits,filters:b.data.filters}:null}},getCamera(){return ae()},setCamera(w){b.renderer?.setCameraState(w,{animate:!1})},selectNode(w){At(w,{center:!0})},focusNode(w){gn(w,{select:!0})},waitForIdle(){return!b.loading&&(b.layoutState==="done"||b.layoutState==="idle"||b.layoutState==="unavailable")?Promise.resolve(pn.getState()):new Promise(w=>{r.push(()=>w(pn.getState()))})},dispose(){b.disposed||(fe(),b.disposed=!0,b.loadSeq+=1,t.abort(),Z.dispose(),Le(),Vr.disconnect(),qr.disconnect(),window.removeEventListener("popstate",Or),window.removeEventListener("hashchange",Ur),window.removeEventListener("keydown",Hr),document.removeEventListener("visibilitychange",$r),b.statusTimer&&clearTimeout(b.statusTimer),b.persistTimer&&clearTimeout(b.persistTimer),document.body.classList.remove("graph-mode"),n.replaceChildren(),n.__callerwikiGraphHandle===pn&&delete n.__callerwikiGraphHandle,i())}};return n.__callerwikiGraphHandle=pn,pn}export{lg as mountGraph};

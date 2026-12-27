/** Conversation-first shell with responsive work and navigation drawers. */
export function workspaceStyles(): string {
  return `
.saw-frame{width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;container:saw-frame / inline-size}
.saw{
  --saw-accent:#185D4A;
  --saw-on-accent:#fff;
  --saw-selection:light-dark(#E9F3EE,#244035);
  --saw-selection-ink:light-dark(#134C3D,#BDE4D3);
  --saw-frame-gap:10px;
  box-sizing:border-box;height:100%;min-height:0;min-width:0;
  padding:calc(var(--dsh-frame-top-clearance,0px) + var(--saw-frame-gap)) var(--saw-frame-gap) var(--saw-frame-gap);
  display:grid;grid-template-columns:148px minmax(0,1fr) 310px;grid-template-rows:minmax(0,1fr);gap:var(--saw-frame-gap);
  position:relative;isolation:isolate;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit;font-size:13px;line-height:1.6
}
.saw *{box-sizing:border-box}
.saw [hidden]{display:none!important}
.saw h1,.saw h2,.saw h3,.saw h4,.saw h5,.saw p{margin:0}
.saw h1,.saw h2,.saw h3,.saw h4,.saw h5{min-width:0;line-height:1.35;overflow-wrap:anywhere}
.saw h1{font-size:28px;letter-spacing:-.03em;white-space:normal}
.saw h2{font-size:19px}.saw h3{font-size:14px}.saw h4{font-size:13px}
.saw p+p{margin-top:6px}
.saw button,.saw input,.saw textarea,.saw select{font:inherit;color:var(--dsw-alias-label-primary)}
.saw :focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:3px}
.saw button{cursor:pointer;max-width:100%;white-space:normal;overflow-wrap:anywhere}.saw button:disabled{opacity:.5;cursor:default}
.saw a{color:inherit;overflow-wrap:anywhere;text-underline-offset:3px}.saw svg{flex-shrink:0}
.saw input,.saw textarea,.saw select{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);border-radius:7px;padding:7px 9px;min-width:0}
.saw input::placeholder,.saw textarea::placeholder{color:var(--dsw-alias-label-secondary)}
.saw textarea{resize:vertical;max-height:180px}.saw textarea:disabled{opacity:.7}
/* Fixed workspace panels; navigation and quick overview scroll independently. */
.saw-sidebar,.saw-main,.saw-rail{grid-row:1;display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1)}
.saw-sidebar{grid-column:1;overflow:auto;overscroll-behavior:contain;padding:14px 8px}
.saw-brand{display:flex;align-items:center;gap:8px;min-width:0;padding:2px 7px 17px;font-size:17px;font-weight:750;letter-spacing:-.025em}
.saw-brand-symbol{display:grid;place-items:center;flex:0 0 28px;width:28px;height:28px;border-radius:8px;background:var(--saw-accent);color:var(--saw-on-accent);font-size:15px}
.saw-main{--saw-chat-inset:clamp(13px,3.5cqi,30px);grid-column:2;overflow:hidden;container:saw-main / inline-size}
.saw-rail{grid-column:3;overflow:hidden;padding:14px 10px;background:var(--dsw-alias-bg-base)}
.saw h2.saw-rail-head,.saw-rail-head h2,.saw-drawer-head h2{font-size:14px}
.saw-rail>.saw-rail-head{flex-shrink:0;margin:4px 5px 9px}
.saw-rail-content{min-width:0;min-height:0}.saw-rail>.saw-rail-content{flex:1;padding:4px}
.saw-rail>.saw-rail-content,.saw-drawer-nav,.saw-drawer-sheet>.saw-rail-content{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
.saw-workbench-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.saw-workbench-tabs>button{min-width:0;min-height:40px;padding:8px 4px;background:transparent;border:0;border-radius:0;border-bottom:2px solid transparent;color:var(--dsw-alias-label-secondary);font-size:12px;outline-offset:-3px}
.saw-workbench-tabs>button:hover{background:var(--dsw-alias-bg-layer-2)}
.saw-workbench-tabs>button[aria-pressed=true]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--saw-selection-ink);font-weight:700}
.saw-current-work{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;margin-bottom:12px;padding:12px;border-radius:10px;background:var(--saw-selection);color:var(--saw-selection-ink);overflow-wrap:anywhere}
.saw-current-work h3{font-size:14px}.saw-current-work :is(p,small){margin:0;font-size:12px;color:inherit}.saw-current-work>.saw-btn{justify-self:start;margin-top:3px;font-size:12px}
.saw-env{min-width:0;overflow-wrap:anywhere;font-size:12px;line-height:1.6}.saw-env .saw-box{padding:10px}.saw-env .saw-box h3{font-size:13px}.saw-env .saw-list{padding-inline-start:18px}.saw-env code{white-space:normal}
.saw-rail-group{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base)}
.saw-rail-group+.saw-rail-group{margin-top:8px}
.saw-rail-group>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:40px;padding:8px 10px;list-style:none;border-radius:8px;cursor:pointer;font-size:12px;font-weight:650;overflow-wrap:anywhere}
.saw-rail-group>summary::-webkit-details-marker{display:none}.saw-rail-group>summary:hover{background:var(--dsw-alias-bg-layer-2)}
.saw-rail-fold{flex:none;font-size:18px;line-height:1;color:var(--dsw-alias-label-secondary)}.saw-rail-group[open]>summary .saw-rail-fold{transform:rotate(90deg)}
.saw-rail-body{display:grid;gap:2px;padding:5px;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-rail-body>.saw-meta{padding:5px 6px;font-size:11px;overflow-wrap:anywhere}.saw-rail-body>footer{padding:3px 2px 0}
.saw-rail-item{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;width:100%;min-height:35px;padding:6px 7px;border:0;border-radius:6px;background:transparent;text-align:start}
.saw-rail-item>span:first-child{min-width:0}.saw-rail-item strong,.saw-rail-item small{display:block;overflow-wrap:anywhere}.saw-rail-item strong{font-size:12px;font-weight:600}.saw-rail-item small,.saw-rail-item>span[aria-hidden=true]{font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-rail-item:hover{background:var(--dsw-alias-bg-layer-2)}.saw-rail-item[aria-current=page]{background:var(--saw-selection);color:var(--saw-selection-ink)}.saw-rail-item[aria-current=page] :is(small,[aria-hidden=true]){color:inherit}
/* Modal drawers stay in the native top layer and leave the center grid alone. */
.saw-drawer{--saw-drawer-top:max(var(--dsh-frame-top-clearance,0px),env(safe-area-inset-top,0px));position:fixed;inset:var(--saw-drawer-top) 0 auto auto;width:min(350px,calc(100% - 20px));max-width:100%;height:calc(100% - var(--saw-drawer-top));height:calc(100dvh - var(--saw-drawer-top));max-height:calc(100% - var(--saw-drawer-top));margin:0;padding:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px 0 0 12px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);overflow:hidden}
.saw-drawer[data-kind=nav]{left:0;right:auto;width:min(252px,calc(100% - 20px));border-radius:0 12px 12px 0}
.saw-drawer::backdrop{background:color-mix(in srgb,var(--dsw-alias-bg-base,Canvas),black 75%);opacity:.45}
.saw-drawer-sheet{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;min-height:0;overflow:hidden}
.saw-drawer-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.saw-drawer-head>.saw-btn{flex:none}.saw-drawer-nav,.saw-drawer-sheet>.saw-rail-content{padding:12px;padding-block-end:max(12px,env(safe-area-inset-bottom,0px))}
.saw-top{position:relative;display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:0 0 auto;min-width:0;min-height:53px;padding:9px 23px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.saw-breadcrumbs{flex:1 1 140px;min-width:0}.saw-breadcrumbs h1{font-size:19px;font-weight:700}
.saw-top-actions{display:flex;align-items:center;gap:8px;margin-inline-start:auto;min-width:0;max-width:100%;flex-wrap:wrap}
.saw-main-body{position:relative;display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;overflow:hidden}
.saw-overview-host,.saw-projects-host{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;overflow:hidden}
.saw-overview>.saw-next-action,.saw-overview>.saw-brief-card{margin-bottom:24px}.saw-project-preview-grid{width:100%}
.saw-main-body>.saw-banner{margin:12px 30px 0}.saw-main-body>.saw-boundary{margin:8px 30px 0}
.saw-view-scroll{flex:1;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:32px 30px 36px}
.saw-content{width:100%;max-width:1180px;margin-inline:auto;min-width:0}.saw-page-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:25px}.saw-page-heading>div{min-width:0}.saw-page-heading p{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.saw-eyebrow{font-size:10px;letter-spacing:.14em;font-weight:700;color:var(--dsw-alias-label-secondary);margin-bottom:6px}.saw-page-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;flex-shrink:0;padding:5px 30px;font-size:10px;color:var(--dsw-alias-label-secondary);border-top:1px solid var(--dsw-alias-border-l1)}
.saw :is(.saw-suite-drawer,.saw-menu-toggle,.saw-rail-toggle){display:none;flex-shrink:0;min-height:32px}
.saw-connection{display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-connection i{width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.saw-connection-error{color:var(--dsw-alias-state-error-primary)}
.saw-meta,.saw-message-head time,.saw-fields dt{color:var(--dsw-alias-label-secondary);font-size:12px}
.saw-search{flex:1;min-width:120px;max-width:240px;margin-inline-start:auto}.saw-search input{width:100%}
.saw-btn{display:inline-flex;justify-content:center;align-items:center;gap:5px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;padding:6px 10px;min-height:32px;background:var(--dsw-alias-bg-layer-1);text-align:center;overflow-wrap:anywhere}
.saw-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.saw-btn[aria-pressed=true]{border-color:var(--dsw-alias-label-primary);font-weight:600}
.saw :is(.saw-send,.saw-action-primary){background:var(--saw-accent);color:var(--saw-on-accent);border-color:var(--saw-accent);font-weight:650}
.saw :is(.saw-send,.saw-action-primary):hover:not(:disabled){background:var(--saw-accent);text-decoration:underline;text-underline-offset:3px}
.saw .saw-text-btn{background:transparent;border:0;font-size:12px;padding:4px 6px}.saw .saw-text-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2)}
.saw-icon-btn{width:32px;padding:4px;font-size:18px}
.saw-banner{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:8px;padding:8px 10px;flex-shrink:0;overflow-wrap:anywhere}
.saw-boundary{font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-boundary summary{cursor:pointer;font-size:11px;list-style:none;padding:4px 0;white-space:nowrap}
.saw-boundary summary::-webkit-details-marker{display:none}
.saw-boundary[open]{position:absolute;top:0;inset-inline:0;z-index:4;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:12px 16px;color:var(--dsw-alias-label-primary)}
.saw-boundary p{margin-top:8px;max-width:70em}
.saw-safety-dot{display:inline-block;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-label-secondary);margin:0 6px 1px 0}
.saw-error{color:var(--dsw-alias-state-error-primary)}
.saw-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.saw-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
/* Overview is one next action and a compact project index, not another board. */
.saw-overview-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(230px,.85fr);gap:20px;align-items:stretch}
.saw-next-action{position:relative;display:flex;flex-direction:column;min-width:0;min-height:240px;padding:24px 27px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}
.saw-next-action::before{content:'';position:absolute;inset:26px auto 26px 0;width:3px;border-radius:3px;background:var(--dsw-alias-label-secondary)}
.saw-next-action h2{font-size:21px;letter-spacing:-.02em;margin:14px 0 9px;max-width:450px}.saw-next-action>p{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:430px}.saw-next-action>.saw-row:last-child{margin-top:auto;padding-top:22px}.saw-next-action>.saw-decision{flex:1;padding:0;border:0;border-radius:0;background:transparent}.saw-next-action .saw-decision h4{font-size:21px;margin:14px 0 9px;display:block;overflow:visible}
.saw-brief-card{display:flex;flex-direction:column;align-items:flex-start;gap:9px;min-width:0;padding:24px;border-radius:11px;background:var(--dsw-alias-bg-layer-2);overflow-wrap:anywhere}.saw-brief-card h3{font-size:16px}.saw-brief-card p{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:250px}.saw-brief-card>.saw-btn{margin-top:auto}.saw-mini-emblem{display:grid;place-items:center;width:37px;height:37px;border-radius:11px;background:var(--dsw-alias-bg-layer-1);margin-bottom:6px}
.saw-home-bottom{margin-top:28px}.saw-home-activity{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:22px;padding:12px 2px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-project-preview-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-top:14px}.saw-project-preview{display:flex;flex-direction:column;gap:12px;min-width:0;padding:18px;text-align:start;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-project-preview h3{font-size:13px}.saw-project-preview footer{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:10px;color:var(--dsw-alias-label-secondary)}
.saw-project-purpose{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:3px}.saw-project-state{font-size:12px;color:var(--dsw-alias-label-secondary)}.saw-project-mark{display:grid;place-items:center;flex:0 0 37px;width:37px;height:37px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:11px;font-weight:650}
/* Collection → one project → one work; object lists share a quiet single surface. */
.saw-project-collection{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.saw-project-card{display:flex;flex-direction:column;min-width:0;padding:23px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-project-card h2{font-size:19px;margin:17px 0 5px}.saw-project-card p{font-size:12px;color:var(--dsw-alias-label-secondary);min-height:40px}.saw-project-card>.saw-btn{width:100%;margin-top:auto}.saw-project-counts{display:flex;gap:17px;flex-wrap:wrap;padding:19px 0;margin-top:17px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-project-counts strong{display:block;font-size:16px;color:var(--dsw-alias-label-primary)}
.saw-projects{flex:1;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:32px 30px 36px}.saw-projects.saw-view-scroll{padding:32px 30px 36px}.saw-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;flex-wrap:wrap;margin-bottom:25px}.saw-actions{display:flex;gap:8px;flex-wrap:wrap}.saw-project-collection{margin-top:20px}.saw-project-card h3{font-size:19px;margin-bottom:5px}.saw-project-card details{margin:12px 0}.saw-project-card code,.saw-projects code{overflow-wrap:anywhere}
.saw-project-detail{min-width:0}.saw-project-detail-top{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:24px}.saw-project-detail-top .saw-project-mark{width:47px;height:47px;flex-basis:47px;font-size:13px}
.saw-project-tabs,.saw-work-tabs{display:flex;align-items:stretch;gap:23px;min-width:0;max-width:100%;flex-wrap:wrap;border-bottom:1px solid var(--dsw-alias-border-l1);margin-bottom:22px;padding:0}
.saw-project-tabs .saw-btn,.saw-work-tabs .saw-btn{border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;padding:11px 2px;min-height:40px}
.saw-project-tabs .saw-btn[aria-pressed=true],.saw-project-tabs .saw-btn[aria-current],.saw-work-tabs .saw-btn[aria-pressed=true],.saw-work-tabs .saw-btn[aria-current]{border-bottom-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary);font-weight:700}
.saw-work-list{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}
.saw-work-row{display:grid;grid-template-columns:10px minmax(0,1fr) 140px 120px 18px;align-items:center;gap:16px;width:100%;min-width:0;padding:20px 23px;text-align:start;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);background:transparent;border-radius:0;overflow-wrap:anywhere}.saw-work-row:last-child{border-bottom:0}.saw-work-row>*{min-width:0}.saw-work-row h3{font-size:13px;margin-bottom:4px}.saw-work-row p{font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-row-state{font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-row-time{font-size:10px;color:var(--dsw-alias-label-secondary)}.saw-work-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.saw-work-row:where(:not(:has(>.saw-work-dot))){grid-template-columns:minmax(0,1fr) 140px 18px;gap:8px 16px}.saw-work-row:where(:not(:has(>.saw-work-dot)))>strong{grid-column:1;grid-row:1;font-size:13px}.saw-work-row:where(:not(:has(>.saw-work-dot)))>p:not(.saw-meta){grid-column:1;grid-row:2;margin:0}.saw-work-row:where(:not(:has(>.saw-work-dot)))>span{grid-column:2;grid-row:1;font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-work-row:where(:not(:has(>.saw-work-dot)))>.saw-meta{grid-column:2;grid-row:2;font-size:10px;margin:0}.saw-work-row:where(:not(:has(>.saw-work-dot)))::after{content:'→';grid-column:3;grid-row:1/3;color:var(--dsw-alias-label-secondary)}
.saw-work-row:is(article){display:flex;flex-wrap:wrap;gap:10px 16px}.saw-work-row:is(article)>h3{flex:1 1 220px;margin:0}.saw-work-row:is(article)>p{flex-basis:100%;margin:0}.saw-work-row:is(article)>details{min-width:0;max-width:100%;font-size:11px}.saw-work-row:is(article)::after{content:none}
.saw-work-summary>div+div,.saw-work-summary>p+div{margin-top:18px}.saw-work-summary h4{margin-bottom:6px;color:var(--dsw-alias-label-secondary);font-size:12px}.saw-projects .saw-work-detail{display:block;flex:none;min-height:auto;overflow:visible}.saw-projects .saw-work-detail>button{margin-bottom:20px}.saw-projects .saw-work-detail h3{font-size:23px;margin-bottom:8px}.saw-projects .saw-work-summary h3{font-size:12px}
.saw-work-structure{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(240px,.8fr);gap:20px;align-items:start}.saw-work-summary{min-width:0;padding:25px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-work-summary h3{font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:10px}.saw-work-summary .saw-lead{font-size:17px;line-height:1.7;max-width:620px}.saw-work-summary .saw-next{padding-top:16px;margin-top:18px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dsw-alias-label-secondary)}
/* Inbox never hides an unselected list: only an explicit selected detail replaces it on mobile. */
.saw-inbox-layout{display:grid;grid-template-columns:285px minmax(0,1fr);gap:20px;align-items:start;min-width:0}.saw-inbox-list{display:grid;align-content:start;gap:9px;min-width:0}.saw-inbox-item{display:block;width:100%;min-width:0;padding:18px;text-align:start;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-inbox-item h3{font-size:12px;margin:9px 0 7px}.saw-inbox-item p{font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-inbox-item:is([aria-current]:not([aria-current=false]),[aria-pressed=true],[data-selected=true]){border-color:var(--dsw-alias-border-l2);background:var(--saw-selection);color:var(--saw-selection-ink)}
.saw-inbox-item:is([aria-current]:not([aria-current=false]),[aria-pressed=true],[data-selected=true]) p{color:inherit}
.saw-decision-detail{min-width:0;max-width:760px;padding:26px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-decision-detail h2{font-size:21px;letter-spacing:-.025em;margin:14px 0 10px}.saw-decision-detail>.saw-box:first-of-type{margin-top:0}.saw-decision-detail p{font-size:12px;line-height:1.85}.saw-decision-origin{display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:11px;margin-bottom:21px;color:var(--dsw-alias-label-secondary)}.saw-inbox-back{display:none}
.saw-choice{display:flex;align-items:flex-start;gap:10px;padding:14px 15px;margin-top:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-base);cursor:pointer;overflow-wrap:anywhere}.saw-choice input{flex-shrink:0;margin-top:5px}.saw-choice:has(input:checked){border-color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}.saw-choice strong{display:block;font-size:12px}.saw-choice small{display:block;font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:4px}
/* Settings keeps categories, object lists and the selected editor distinct. */
.saw-settings-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}.saw-setting-tile{display:flex;flex-direction:column;align-items:flex-start;min-width:0;min-height:210px;padding:25px;text-align:start;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-setting-tile>svg{margin-bottom:24px}.saw-setting-tile h2{font-size:17px}.saw-setting-tile p{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:8px;max-width:250px}.saw-setting-tile footer{font-size:11px;margin-top:auto;padding-top:20px}
.saw-setting-list{max-width:900px;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}.saw-setting-list-row{display:flex;align-items:center;gap:16px;flex-wrap:wrap;min-width:0;width:100%;padding:20px 23px;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);background:transparent;text-align:start;overflow-wrap:anywhere}.saw-setting-list-row:last-child{border-bottom:0}.saw-setting-list-row>div{flex:1;min-width:0}.saw-setting-list-row h3{font-size:12px}.saw-setting-list-row p{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:4px}.saw-setting-detail{max-width:720px;min-width:0;padding:25px}.saw-editor-footer{display:flex;align-items:center;gap:13px;flex-wrap:wrap;margin-top:23px;padding-top:18px;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-project-preview:hover,.saw-setting-tile:hover{border-color:var(--dsw-alias-label-secondary)}.saw-work-row:hover,.saw-setting-list-row:hover{background:var(--dsw-alias-bg-layer-2)}
/* Persistent conversation/system mounts retain their existing selectors and hidden contract. */
.saw-workspace{flex:1;min-height:0;min-width:0;display:flex;overflow:hidden}
.saw-workspace[data-mobile-tab=board]{padding:28px 30px 0}.saw-workspace[data-mobile-tab=board] .saw-chat{display:none}
.saw-workspace[data-mobile-tab=chat] .saw-board-region{display:none}
.saw-board-region{position:relative;display:flex;flex:1;flex-direction:column;width:100%;min-width:0;min-height:0;overflow:hidden}
.saw-board-head{display:flex;align-items:center;gap:8px;padding:0 0 16px;flex-shrink:0;flex-wrap:wrap}
.saw-board-head h2{font-size:20px;letter-spacing:-.025em;margin-inline-end:12px}
.saw-work-scroll{flex:1;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:0 4px 16px 0;display:flex;flex-direction:column;gap:24px}
.saw-work-scroll>.saw-ledger,.saw-work-scroll>.saw-briefing-group{flex-shrink:0}
.saw-briefing-group .saw-goal-row{grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;overflow-wrap:anywhere;white-space:normal}.saw-goal-row>small{grid-column:1/-1}.saw-briefing-group .saw-work-detail{overflow-wrap:anywhere;min-width:0}.saw-work-detail ul{padding-inline-start:20px}@media(max-width:480px){.saw-briefing-group .saw-goal-row{grid-template-columns:minmax(0,1fr)}}
.saw-ledger{min-width:0}
.saw-ledger-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap}
.saw-ledger-head h3{font-size:13px}
.saw-scope-details{font-size:11px;color:var(--dsw-alias-label-secondary);max-width:100%}
.saw-scope-details summary{cursor:pointer;list-style:none}.saw-scope-details summary::after{content:" ⌄"}
.saw-scope-details[open]{flex-basis:100%;order:2;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.saw-scope-details p{margin-top:8px}
.saw-coverage{font-size:11px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.saw-registry-list{min-width:0;display:flex;flex-direction:column;gap:18px}.saw-registry-list .saw-column{min-height:0}.saw-registry-list .saw-card-open{display:grid;grid-template-columns:minmax(80px,auto) minmax(0,1fr);gap:6px 14px;align-items:start}.saw-registry-list .saw-card-title{margin:0}.saw-registry-list .saw-card-line{grid-column:2;margin:0}.saw-registry-list .saw-card{border-radius:6px}
.saw-column{display:flex;flex-direction:column;min-height:180px;min-width:0;border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.saw-column-head{display:flex;align-items:center;gap:8px;padding:12px 10px 6px;flex-shrink:0}
.saw-column-head h3{font-size:12px;font-weight:500}
.saw-count{display:inline-block;min-width:20px;text-align:center;padding:1px 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);font-size:11px;color:var(--dsw-alias-label-secondary)}
.saw-column-scroll{min-height:0;padding:8px}.saw-column-scroll>.saw-meta{font-size:11px;padding:6px 2px}
.saw-card{border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-base);margin-bottom:8px;overflow:hidden}
.saw-card>.saw-btn{margin:0 8px 8px}
.saw-card-open{display:block;border:0;background:var(--dsw-alias-bg-base);width:100%;padding:10px;text-align:start;white-space:normal;overflow-wrap:anywhere}
.saw-card-open:hover{background:var(--dsw-alias-bg-layer-2)}
.saw-card-title{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600;font-size:14px;line-height:1.45;margin:8px 0}
.saw-card-line{display:block;font-size:12px;margin-top:6px}
.saw-badge{display:inline-block;padding:2px 6px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;font-size:11px}
.saw-attention{font-size:12px;overflow-wrap:anywhere}.saw-attention .saw-fields{display:block}.saw-attention dd{margin:0}
.saw-board-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:36px 20px;border:1px dashed var(--dsw-alias-border-l1);border-radius:12px;text-align:center}
.saw-board-empty h4{font-size:15px;font-weight:500}.saw-board-empty p{font-size:12px;color:var(--dsw-alias-label-secondary);max-width:32em}
.saw-board-empty>.saw-btn{margin-top:8px}
.saw-empty-mark{font-size:28px;line-height:1;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.saw-flow-labels{display:flex;justify-content:center;align-items:center;gap:12px;font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:20px;flex-wrap:wrap}
.saw-flow-labels span+span::before{content:"→";margin-inline-end:12px}
/* Actionable decisions, then observed work. Never an additional task ledger. */
.saw-briefing-group,.saw-recent{display:flex;flex-direction:column;gap:8px;min-width:0;flex-shrink:0}
.saw-group-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:2px}
.saw-group-head h3{font-size:13px}.saw-group-head .saw-btn{font-size:11px;border:0;padding:2px 4px;min-height:28px;background:var(--dsw-alias-bg-layer-1)}
.saw-decision-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px}
.saw-decision{display:flex;flex-direction:column;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere;min-width:0}
.saw-decision h4{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin:4px 0;font-size:14px;line-height:1.5}
.saw-decision>.saw-line-clamp{margin-bottom:12px}.saw-decision>.saw-btn{align-self:flex-start;margin-top:auto;min-height:30px;font-size:12px}
.saw-line-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:12px;color:var(--dsw-alias-label-secondary)}
.saw-source-state{font-size:12px;color:var(--dsw-alias-label-secondary);padding:10px 12px;border-inline-start:2px solid var(--dsw-alias-border-l1)}
.saw-session-work{display:flex;flex-direction:column;gap:8px;min-width:0;flex-shrink:0}
.saw-project-group{min-width:0;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-project-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.saw-project-head h4{font-size:14px;font-weight:600}
.saw-project-head small:last-child{margin-inline-start:auto}
.saw-project-preview-hint{font-size:11px}
.saw-session-work-card h5{font-size:13px}
.saw-session-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:10px}
.saw-session-work-card{padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere;min-width:0}
.saw-session-work-card h5{line-height:1.5;font-weight:600}
.saw-session-line{margin-top:6px;font-size:12px;white-space:pre-wrap}
.saw-session-facts{margin-top:10px;color:var(--dsw-alias-label-secondary);font-size:11px}
.saw-session-facts summary{cursor:pointer}.saw-session-facts>span{display:block;margin-top:4px}
.saw-session-decision{margin-top:8px;padding-inline-start:8px;border-inline-start:2px solid var(--dsw-alias-label-primary);font-size:12px;white-space:pre-wrap}
.saw-session-decision small{color:var(--dsw-alias-label-secondary)}
.saw-session-source{margin-top:4px}
.saw-session-work-card>.saw-text-btn{margin-top:8px}
.saw-session-excluded{margin-top:8px}.saw-session-excluded>summary{cursor:pointer;font-size:12px}
.saw-session-excluded>p,.saw-session-excluded>.saw-session-work-card,.saw-session-excluded>.saw-btn{margin-top:8px}
/* Fixed conversation chrome; only the message stream and composer extras scroll. */
.saw-chat{position:relative;flex:1;width:100%;max-width:930px;margin-inline:auto;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.saw-section-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-shrink:0}
.saw-chat>.saw-section-head{padding:10px var(--saw-chat-inset)}.saw-section-head h2{font-size:16px}
.saw-head-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}
.saw-chat-inner{flex:1;min-height:0;min-width:0;display:flex;flex-direction:column;overflow:hidden}.saw-chat-inner>:not(.saw-messages){flex-shrink:0}
.saw-messages{flex:1;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;padding:16px var(--saw-chat-inset);display:flex;flex-direction:column;gap:14px;scrollbar-gutter:stable}.saw-messages>*{flex-shrink:0}
.saw-recent-details{font-size:12px}.saw-recent-details summary{cursor:pointer;color:var(--dsw-alias-label-secondary);margin:8px 0}
.saw-new-reply{padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);flex-shrink:0}.saw-new-reply p{margin:6px 0}
.saw-record-row{display:block;width:100%;text-align:start;border:0;border-top:1px solid var(--dsw-alias-border-l1);padding:10px 0;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-record-row:hover{background:var(--dsw-alias-bg-layer-2)}
.saw-record-heading{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
.saw-record-heading strong{min-width:0;display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;font-size:13px}.saw-record-heading .saw-badge{flex-shrink:0;max-width:45%}
.saw-record-summary{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.saw-history-selector{display:flex;align-items:center;gap:6px;padding:8px 10px;font-size:12px}.saw-history-selector select{flex:1;max-width:100%}
.saw-message{flex-shrink:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:10px;background:var(--dsw-alias-bg-base);overflow-wrap:anywhere}.saw-message-user{margin-inline-start:clamp(12px,4cqi,42px);background:var(--saw-selection);color:var(--saw-selection-ink)}.saw-message-notice{border-inline-start:3px solid var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.saw-message-head{display:flex;justify-content:space-between;gap:8px;align-items:baseline;margin-bottom:6px}.saw-message-head time{font-size:10px}.saw-message-user .saw-message-head time,.saw-message-user .saw-meta{color:inherit}
.saw-pre{white-space:pre-wrap;overflow-wrap:anywhere}.saw-empty{padding:18px 4px;color:var(--dsw-alias-label-secondary)}.saw-empty h3{color:var(--dsw-alias-label-primary);margin-bottom:8px}
.saw-composer{flex:none;display:flex;flex-direction:column;gap:6px;min-width:0;max-block-size:clamp(7.5rem,60%,14rem);padding:7px max(var(--saw-chat-inset),calc((100% - 870px) / 2)) 9px;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.saw-compose-support{display:flex;flex:0 1 auto;flex-direction:column;gap:6px;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}.saw-compose-support>*{flex-shrink:0}
.saw-composer textarea{flex:none;width:100%;height:52px;min-height:0;border-radius:8px;padding:6px 9px;line-height:1.45;resize:none}.saw-composer textarea:focus-visible,.saw-compose-support :focus-visible{outline-offset:-2px}
.saw-chat-context{display:flex;flex-direction:column;gap:10px;min-width:0;flex-shrink:0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);overflow-wrap:anywhere}.saw-chat-context>div,.saw-chat-context>section{min-width:0;max-width:100%}
.saw-compose-attachments{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;min-width:0;max-width:100%}.saw-compose-attachment{display:flex;align-items:flex-start;gap:3px;min-width:0;max-width:100%}.saw-compose-attachment>.saw-btn{flex:none;min-height:30px;padding:3px 8px}.saw-attachment{display:flex;align-items:center;min-width:0;min-height:34px;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);overflow-wrap:anywhere}.saw-attachment img{display:block;max-width:100%;object-fit:contain}
.saw-compose-image-help{flex:none;line-height:1.35;font-size:11px;overflow-wrap:anywhere}
.saw-compose-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.saw-compose-toolbar .saw-btn{font-size:11px;min-height:28px;padding:4px 7px}.saw-compose-toolbar label.saw-btn{position:relative;cursor:pointer}.saw-compose-toolbar label.saw-btn:has(input:disabled){opacity:.5;cursor:default}.saw-compose-toolbar label.saw-btn:focus-within{outline:2px solid var(--dsw-alias-label-primary);outline-offset:-2px}
.saw-compose-footer{display:flex;flex:none;align-items:center;gap:7px;min-width:0}.saw-compose-footer>.saw-send{flex:none;min-width:76px;margin-inline-start:auto;padding:5px 10px}.saw-compose-footer>.saw-meta{min-width:0;font-size:10px;overflow-wrap:anywhere}
.saw-compose-footer>.saw-chip{min-width:0;font-size:11px}.saw-compose-target-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.saw-compose-recipient{min-width:0;color:var(--dsw-alias-label-primary);font-size:11px;font-weight:650;overflow-wrap:anywhere}
.saw-chip{display:inline-flex;align-items:center;gap:5px;max-width:100%;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--saw-selection);color:var(--saw-selection-ink);padding:3px 5px;overflow-wrap:anywhere}.saw-chip .saw-btn{flex:none;padding:0 6px;min-height:26px}
.saw-request{padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;display:grid;gap:6px}
.saw-receipt{font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-message-technical summary{cursor:pointer}
/* Existing complete review/detail paths remain readable and independently scrollable. */
.saw-detail{position:absolute;inset:0 0 0 auto;width:min(560px,100%);z-index:2;display:flex;flex-direction:column;min-height:0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.saw-work-detail{position:relative;inset:auto;z-index:auto;display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;width:100%;max-width:none;border:0;border-radius:0;background:transparent;overflow:hidden}
.saw-work-detail>.saw-detail-head{padding:28px 30px 18px;border:0;align-items:flex-start;flex-wrap:wrap}.saw-work-detail>.saw-detail-head h2{font-size:26px;white-space:normal;overflow-wrap:anywhere}.saw-work-detail>.saw-detail-tabs{margin:0 30px;padding:0;gap:23px}.saw-work-detail>.saw-detail-scroll{padding:24px 30px 32px}.saw-work-detail>.saw-detail-actions{padding:12px 30px}
.saw-detail-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-shrink:0}
.saw-detail-head h2{overflow-wrap:anywhere;min-width:0}
.saw-detail:not(.saw-work-detail)>.saw-detail-head h2{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;line-height:1.6}.saw-detail-head>.saw-btn{flex-shrink:0}
.saw-original-request{font-size:12px;margin-bottom:14px;overflow-wrap:anywhere}.saw-original-request>p{margin-top:8px;padding:10px;background:var(--dsw-alias-bg-base);border-radius:7px}
.saw-result-status{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.saw-ticket-review{margin:12px 0;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);overflow-wrap:anywhere}.saw-ticket-review-compact{margin:8px 0;padding:9px}.saw-ticket-review-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.saw-ticket-review-report{margin-top:9px}.saw-ticket-review-list{margin-top:8px}.saw-ticket-review-list>strong{display:block;margin-bottom:4px}.saw-ticket-review-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px}.saw-ticket-review textarea{display:block;width:100%;margin-top:9px;resize:vertical;box-sizing:border-box}
.saw-result-section{padding:12px 0;border-bottom:1px solid var(--dsw-alias-border-l1);overflow-wrap:anywhere}.saw-result-section h3{margin-bottom:8px}
.saw-checks{list-style:none;padding:0;margin:8px 0}.saw-checks>li{padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-check-heading{display:flex;align-items:flex-start;gap:8px;justify-content:space-between}.saw-check-heading strong{min-width:0;overflow-wrap:anywhere;font-weight:500}.saw-check-heading .saw-badge{flex-shrink:0}.saw-checks p{font-size:12px;margin-top:6px;color:var(--dsw-alias-label-secondary)}
.saw-result-technical{margin-top:16px;font-size:12px;overflow-wrap:anywhere}.saw-result-technical summary,.saw-original-request summary{cursor:pointer}
.saw-detail-tabs{display:flex;flex-wrap:wrap;gap:6px;padding:10px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-shrink:0}
.saw-detail-scroll,.saw-system-scroll{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px;scrollbar-gutter:stable}
.saw-detail-actions{display:flex;flex-wrap:wrap;gap:8px;padding:10px 12px;border-top:1px solid var(--dsw-alias-border-l1);flex-shrink:0}
.saw-box{padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);margin:8px 0;overflow-wrap:anywhere;flex-shrink:0}.saw-box h3,.saw-box h4{margin:0 0 6px}.saw-box .saw-row{margin-top:10px}
.saw-fields{display:grid;grid-template-columns:minmax(84px,auto) minmax(0,1fr);gap:6px 10px;margin:8px 0;overflow-wrap:anywhere;white-space:pre-wrap}.saw-fields dt{align-self:start}.saw-fields dd{margin:0;min-width:0}.saw-fields .saw-fields{margin:0;grid-template-columns:minmax(60px,auto) minmax(0,1fr)}
.saw-list{padding-left:20px;margin:4px 0;white-space:pre-wrap}.saw-list li+li{margin-top:4px}.saw-brief section{margin:12px 0}.saw-brief h4{margin-bottom:4px}
.saw-fingerprint{font-size:11px;word-break:break-all;white-space:pre-wrap}
.saw-timeline{list-style:none;margin:0;padding:0}.saw-timeline li{border-inline-start:2px solid var(--dsw-alias-border-l1);padding:6px 12px 16px;display:grid;gap:4px}.saw-timeline time,.saw-timeline small{font-size:12px;color:var(--dsw-alias-label-secondary)}
.saw-setting{padding:10px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-primary-panel{flex:1;min-width:0;min-height:0}
.saw-system{position:relative;flex:1;min-width:0;min-height:0;width:100%;display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);overflow:hidden}
.saw-daily>.saw-system{border:0;border-radius:0;background:transparent}.saw-daily>.saw-system>.saw-detail-head{padding:28px 30px 18px;border:0;flex-wrap:wrap;align-items:flex-start}.saw-daily>.saw-system>.saw-detail-head h2{font-size:26px}.saw-daily>.saw-system>.saw-system-scroll{padding:0 30px 36px}.saw-daily>.saw-system>.saw-system-scroll>div:not([hidden]){min-width:0}
.saw-inspector{position:absolute;inset:48px 0 0;display:flex;flex-direction:column;min-height:0;z-index:3;background:var(--dsw-alias-bg-layer-1);border-top:1px solid var(--dsw-alias-border-l1)}
.saw-inspector-scroll{flex:1;min-height:0;overflow:auto;padding:12px;overscroll-behavior:contain}.saw-inspector .saw-box{margin:0;border:0;padding:0}
.saw-confirm{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:10px;padding:18px;width:min(600px,calc(100% - 32px));max-height:calc(100% - 40px);overflow:auto}
.saw-confirm::backdrop{background:var(--dsw-alias-bg-base);opacity:.72}.saw-confirm h2{margin-bottom:8px}.saw-confirm-body{max-height:45vh;overflow:auto;margin:12px 0}
.saw-reason{display:flex;flex-direction:column;gap:6px;margin:12px 0}.saw-reason textarea{width:100%}.saw-confirm .saw-row{justify-content:flex-end}
.saw-image-figure{margin:0;padding:8px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:7px}.saw-image-figure figcaption{margin-bottom:6px;font-size:12px}.saw-image-figure img{display:block;max-width:100%;height:auto}
.saw-primary-nav{display:flex;flex-direction:column;flex:1 0 auto;gap:4px;width:100%;min-width:0}
.saw-primary-nav .saw-btn,.saw-nav-item{display:flex;align-items:center;justify-content:flex-start;gap:7px;width:100%;min-width:0;min-height:38px;padding:8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:550;text-align:start}
.saw-primary-nav .saw-btn:hover,.saw-nav-item:hover{background:var(--dsw-alias-bg-layer-2)}.saw-primary-nav .saw-btn:is([aria-pressed=true],[aria-current=page]),.saw-nav-item[aria-current=page]{background:var(--saw-selection);color:var(--saw-selection-ink);font-weight:700}
.saw-nav-icon{display:inline-grid;place-items:center;flex:0 0 17px;width:17px;font-size:16px}.saw-nav-text{min-width:0;overflow-wrap:anywhere}.saw-nav-badge{margin-inline-start:auto;min-width:18px;padding:0 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);font-size:10px}
.saw-nav-settings{margin-top:auto;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l1)}
.saw-drawer-nav{display:flex;flex-direction:column}
/* The outer frame controls panel visibility; the effective main width controls its views. */
@container saw-frame (min-width:951px){
.saw:has(>.saw-rail[hidden]){grid-template-columns:148px minmax(0,1fr)}
}
@container saw-frame (max-width:1120px){
.saw{--saw-frame-gap:8px;grid-template-columns:128px minmax(0,1fr) 260px}
}
@container saw-frame (max-width:950px){
.saw{grid-template-columns:148px minmax(0,1fr)}.saw>.saw-rail{display:none}.saw .saw-rail-toggle{display:inline-flex}
}
@container saw-frame (max-width:690px){
.saw{--saw-frame-gap:6px;grid-template-columns:minmax(0,1fr)}.saw>.saw-sidebar{display:none}.saw>.saw-main{grid-column:1}.saw .saw-menu-toggle{display:inline-flex}
}
@container saw-main (min-width:1330px){.saw-view-scroll,.saw-projects.saw-view-scroll{padding:40px 55px}.saw-overview-grid{gap:25px}.saw-next-action{min-height:260px}.saw-project-preview-grid{gap:19px}}
@container saw-main (max-width:880px){
.saw-view-scroll,.saw-projects,.saw-projects.saw-view-scroll{padding:27px 24px}.saw-main-body>.saw-banner{margin-inline:24px}.saw-main-body>.saw-boundary{margin-inline:24px}
.saw-project-collection{grid-template-columns:repeat(2,minmax(0,1fr))}.saw-inbox-layout{grid-template-columns:245px minmax(0,1fr)}.saw-work-structure{grid-template-columns:minmax(0,1fr)}.saw-work-row{grid-template-columns:8px minmax(0,1fr) 95px 18px}.saw-work-row:where(:not(:has(>.saw-work-dot))){grid-template-columns:minmax(0,1fr) 95px 18px}.saw-work-row .saw-row-time{display:none}
.saw-overview-grid{grid-template-columns:minmax(0,1.4fr) minmax(200px,.8fr)}.saw-next-action,.saw-brief-card{padding:22px}.saw-settings-grid{gap:12px}.saw-setting-tile{padding:20px}
.saw-detail:not(.saw-work-detail){width:min(600px,100%)}
}
@container saw-main (max-width:750px){
.saw-overview-grid{grid-template-columns:minmax(0,1fr)}.saw-brief-card{min-height:0;flex-direction:row;align-items:center;gap:16px;padding:18px 20px;flex-wrap:wrap}.saw-brief-card p{max-width:none}.saw-brief-card>.saw-btn{margin:0 0 0 auto}.saw-mini-emblem{margin:0;flex-shrink:0}.saw-project-preview-grid{grid-template-columns:minmax(0,1fr)}
.saw-inbox-layout{grid-template-columns:220px minmax(0,1fr);gap:14px}.saw-decision-detail{padding:21px}.saw-decision-detail h2{font-size:18px}.saw-settings-grid{grid-template-columns:minmax(0,1fr)}.saw-setting-tile{min-height:0;gap:4px}.saw-setting-tile>svg{margin-bottom:10px}.saw-setting-tile h2{font-size:14px}.saw-setting-tile p{max-width:none}.saw-setting-tile footer{padding-top:10px}.saw-page-heading h1{font-size:24px}
.saw-board-head h2{width:100%;font-size:18px}.saw-board-head{padding-bottom:12px}.saw-search{max-width:none;min-width:80px}.saw-board-head select{max-width:115px}.saw-columns,.saw-session-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.saw-fields{grid-template-columns:minmax(70px,auto) minmax(0,1fr)}
}
@container saw-main (max-width:620px){
.saw-top{min-height:48px;padding:7px 13px;gap:7px}.saw-breadcrumbs{flex-basis:90px}.saw-breadcrumbs h1{font-size:17px}.saw-top-actions{gap:5px}.saw-top-actions>.saw-btn{font-size:11px;padding:5px 8px}.saw-connection{font-size:10px}.saw-view-scroll,.saw-projects,.saw-projects.saw-view-scroll{padding:24px 17px}.saw-main-body>.saw-banner{margin-inline:17px}.saw-main-body>.saw-boundary{margin-inline:17px}.saw-page-footer{padding-inline:14px;gap:3px 12px}.saw-page-heading{margin-bottom:21px;gap:12px}.saw-page-heading h1{font-size:23px}
.saw-next-action{padding:21px;min-height:230px}.saw-next-action h2,.saw-next-action .saw-decision h4{font-size:19px}.saw-brief-card{padding:16px;gap:11px}.saw-brief-card h3{font-size:14px}.saw-project-collection{grid-template-columns:minmax(0,1fr)}.saw-project-card{padding:20px}.saw-project-card p{min-height:0}
.saw-project-tabs,.saw-work-tabs{gap:16px}.saw-work-row{grid-template-columns:7px minmax(0,1fr) 18px;gap:12px;padding:17px 15px}.saw-work-row .saw-row-state{grid-column:2;font-size:11px}.saw-work-row .saw-row-time{display:none}.saw-work-summary{padding:20px}.saw-setting-list-row{gap:12px;padding:17px 15px}.saw-setting-detail{padding:20px}
.saw-work-row:where(:not(:has(>.saw-work-dot))){grid-template-columns:minmax(0,1fr) 18px;gap:5px 10px}.saw-work-row:where(:not(:has(>.saw-work-dot)))>span{grid-column:1;grid-row:3}.saw-work-row:where(:not(:has(>.saw-work-dot)))>.saw-meta{grid-column:1;grid-row:4;overflow-wrap:anywhere}.saw-work-row:where(:not(:has(>.saw-work-dot)))::after{grid-column:2;grid-row:1/3}
.saw-daily>.saw-system>.saw-detail-head{padding:24px 17px 16px}.saw-daily>.saw-system>.saw-detail-head h2{font-size:23px}.saw-daily>.saw-system>.saw-system-scroll{padding:0 17px 24px}.saw-workspace[data-mobile-tab=board]{padding:24px 17px 0}
.saw-inbox-layout{grid-template-columns:minmax(0,1fr)}.saw-inbox-layout[data-selected=true]>.saw-inbox-list,.saw-inbox-list[data-selected=true]{display:none}.saw-inbox-back{display:inline-flex;margin-bottom:16px}.saw-decision-detail{max-width:none;padding:20px}.saw-inbox-item{padding:16px}
.saw-work-detail>.saw-detail-head{padding:24px 17px 16px}.saw-work-detail>.saw-detail-head h2{font-size:23px}.saw-work-detail>.saw-detail-tabs{margin-inline:17px}.saw-work-detail>.saw-detail-scroll{padding:20px 17px 24px}.saw-work-detail>.saw-detail-actions{padding-inline:17px}.saw-detail:not(.saw-work-detail){width:100%}
.saw-head-actions{flex-wrap:wrap;flex-shrink:1;justify-content:flex-end}.saw-section-head{align-items:flex-start;flex-wrap:wrap}.saw-work-scroll{gap:20px}
}
@container saw-main (max-width:440px){
.saw-columns,.saw-session-grid{grid-template-columns:minmax(0,1fr)}.saw-review-entry{font-size:11px;padding:4px 6px}.saw-board-head>.saw-btn{font-size:11px;padding:6px 8px}.saw-fields{grid-template-columns:minmax(0,1fr)}.saw-fields .saw-fields{grid-template-columns:minmax(0,1fr)}.saw-fields dd{margin-bottom:6px}
.saw-compose-footer>#saw-input-help{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
}
@media(max-height:650px){.saw-chat>.saw-section-head{padding-block:6px}.saw-composer{padding-block:5px;gap:5px}.saw-composer textarea{height:44px}.saw-inspector{top:42px}}
/* The frame owns the rail; the daily stack keeps one history and one composer. */
.saw-daily{display:flex;flex:1;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
.saw-daily-tabs,.saw-daily>.saw-today{display:none}.saw[data-home=true] .saw-daily[data-pane=work]>.saw-today{display:block;grid-area:1/1/2/2;overflow:auto;overscroll-behavior:contain;padding:clamp(15px,2.7cqi,38px)}
.saw[data-home=true]{background:var(--dsw-alias-bg-base)}
.saw[data-home=true] .saw-breadcrumbs h1{font-size:18px}
.saw[data-home=true] .saw-daily{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}
.saw[data-home=true] .saw-daily>.saw-workspace{grid-area:1/1/2/2}
.saw[data-home=true] .saw-daily>.saw-composer{grid-area:2/1/3/2;padding-block:10px max(12px,env(safe-area-inset-bottom,0px));overflow:auto}
.saw[data-home=true] .saw-chat>.saw-section-head{flex-wrap:wrap;gap:6px}
.saw[data-home=true] .saw-head-actions{flex-wrap:wrap;gap:4px;min-width:0;flex-shrink:1}
.saw[data-home=true] .saw-head-actions button{font-size:12px;padding:5px 7px}
.saw[data-home=true] .saw-message{border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.7}
.saw[data-home=true] .saw-message-user{align-self:flex-end;max-width:92%}
.saw[data-home=true] .saw-message-assistant{border:0;background:transparent;padding-inline:2px}
.saw[data-home=true] .saw-composer textarea{border-radius:12px;height:64px;padding:10px}
.saw[data-home=true] .saw-compose-footer{flex-wrap:wrap;gap:6px}
.saw-task-context{margin:8px var(--saw-chat-inset) 0;padding:9px 12px;background:var(--dsw-alias-bg-layer-2);border-radius:10px;max-height:32%;overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}
.saw-task-context .saw-today-head{flex-wrap:nowrap}.saw-task-context .saw-btn{font-size:12px;min-height:30px;padding:3px 7px}
.saw-task-context p{margin:4px 0}.saw-task-context small{color:var(--dsw-alias-label-secondary)}
/* Work summaries share the rail and drawer scroll surface. */
.saw-today{min-width:0;min-height:0;overflow-wrap:anywhere}
.saw-today-head,.saw-task-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0}
.saw-today-head{flex-wrap:wrap}.saw-today h2{font-size:17px}.saw-today h3{font-size:14px}
.saw-focus-card{margin:12px 0 16px;padding:12px;border-radius:10px;background:var(--saw-selection);color:var(--saw-selection-ink);overflow-wrap:anywhere}
.saw-focus-card .saw-decision{background:transparent;border:0;padding:0}
.saw-focus-card :is(h3,h4){font-size:15px;margin:6px 0;color:inherit;line-height:1.45}
.saw-focus-card :is(small,p){font-size:12px;color:inherit}
.saw-focus-card .saw-btn{align-self:flex-start;margin-top:9px;font-size:12px}
.saw-task-row{background:transparent;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);width:100%;padding:10px 7px;text-align:start;min-height:42px;line-height:1.5}
.saw-task-row strong,.saw-task-context strong{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px}
.saw-task-row span{color:var(--dsw-alias-label-secondary);font-size:12px;max-width:43%}
.saw-task-row:hover{background:var(--dsw-alias-bg-layer-2)}.saw-task-row[aria-pressed=true]{background:var(--saw-selection);border-radius:8px;color:var(--saw-selection-ink);box-shadow:inset 3px 0 var(--saw-accent)}
.saw-task-row[aria-pressed=true] span{color:inherit}.saw-today-results{margin-top:16px;display:grid;gap:6px}.saw-today-results button{justify-self:start;text-align:start}
.saw-home-links{display:flex;gap:8px;flex-wrap:wrap;padding:6px 0;align-items:center;justify-content:space-between}
.saw-daily:has(.saw-workspace[data-review-open=true]) .saw-task-context{display:none}
@container saw-main (max-width:745px){
 /* Only an explicit work selection can replace chat. Review takes precedence. */
 .saw[data-home=true] .saw-daily{display:flex}
 .saw-daily-tabs{display:flex;flex:none;gap:4px;padding:5px var(--saw-chat-inset)}
 .saw-daily-tabs .saw-btn{flex:1;border:0;min-height:34px}
 .saw-daily-tabs [aria-pressed=true]{background:var(--saw-selection);color:var(--saw-selection-ink)}
 .saw-daily[data-pane=work]:not(:has([data-review-open=true]))>.saw-today{display:block;flex:1;overflow:auto;overscroll-behavior:contain;padding:12px var(--saw-chat-inset)}
 .saw-daily[data-pane=work]:not(:has([data-review-open=true]))>:is(.saw-workspace,.saw-composer){display:none}
 .saw[data-home=true] .saw-connection:not(.saw-connection-error){display:none}
 .saw[data-home=true] .saw-head-actions button{min-height:32px}
}
@media(max-height:560px){.saw[data-home=true] .saw-task-context{max-height:23%}.saw[data-home=true] .saw-daily>.saw-composer{max-block-size:45%;padding-block:5px}.saw[data-home=true] .saw-composer textarea{height:42px}}
.saw-llm{display:flex;align-items:center;gap:5px;flex-wrap:wrap;max-width:100%;min-width:0}
.saw-llm .saw-llm-button{justify-content:flex-start;display:block;max-width:min(100%,20rem);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:9px;background:var(--dsw-alias-bg-layer-2);font-weight:600}
.saw-llm .saw-llm-button::after{content:" ▾"}.saw-llm small{color:var(--dsw-alias-label-secondary);font-size:11px;overflow-wrap:anywhere}
.saw-llm-options{display:grid;gap:5px;flex-basis:100%;min-width:0;max-width:100%;font-size:12px;overflow-wrap:anywhere}
.saw-llm-options select{min-width:0;width:100%;max-width:100%;min-height:32px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base)}
.saw .saw-top-actions>.saw-llm{flex:0 1 auto;max-width:min(100%,22rem);gap:5px}.saw-llm-context{flex-basis:100%;min-width:0;font-size:11px;color:var(--dsw-alias-label-secondary)}.saw-llm-context summary{cursor:pointer}.saw-llm-context p{margin:4px 0}.saw-llm-context .saw-text-btn{font-size:11px;padding:3px 0}
.saw .saw-top-actions .saw-llm-button,.saw .saw-model-setting .saw-llm-button{min-height:32px;max-width:100%;font-size:13px;line-height:1.4;padding:5px 10px;color:var(--dsw-alias-label-primary);border:1px solid var(--dsw-alias-border-l1)}
.saw .saw-top-actions .saw-llm-options{padding:7px 0;text-align:start;min-width:0;max-height:30cqh;overflow:auto}
.saw .saw-model-setting{display:grid;gap:9px;min-width:0}.saw .saw-model-setting .saw-llm{width:100%}.saw .saw-model-setting .saw-llm-options{width:100%}
@container saw-main (max-width:550px){.saw .saw-top-actions>.saw-llm{max-width:min(100%,16rem)}.saw .saw-top-actions:has(.saw-llm){flex:1 1 auto;max-width:100%}.saw .saw-top-actions .saw-llm-button{font-size:12px}}
.saw[data-compact-nav=true] .saw-breadcrumbs{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.saw .saw-breadcrumbs .saw-parent-link{font-size:12px;max-width:100%;min-height:30px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;display:block;background:transparent;border:0;color:var(--dsw-alias-label-secondary);padding:3px 6px}
.saw .saw-breadcrumbs .saw-parent-link:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
@media(prefers-reduced-motion:reduce){.saw *{scroll-behavior:auto;transition:none}}
`
}

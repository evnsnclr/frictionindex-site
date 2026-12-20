(function () {
  'use strict';
  const {h, $, C} = FI, B = window.FIBrief;
  const link = (href, text) => h('a', {href, text});
  const detail = text => h('p', {class:'xp-detail', text});
  const ids = ['tl_eci_frontier', 'exp_btos_ai_expect', 'wiki_agi_views', 'law_federal_ai_bills_title'];
  function tracker(data) {
    const family = $('#family'), kind = $('#kind');
    function render() {
      const tracks = data.tracks.filter(t => (!family.value || t.family === family.value) && (!kind.value || t.kind === kind.value));
      $('#summary').textContent = tracks.length ? tracks.length + (tracks.length === 1 ? ' question' : ' questions')+' · Reviewed ' + data.reviewed : 'No forecasts for this combination. Try all sources.';
      $('#tracks').replaceChildren();
      for (const t of tracks) {
        const history = h('div', {class:'xp-history'});
        for (const o of t.observations.slice(-3)) {
          const value = o.year || o.window || (o.month ? C.periodLabel(C.parseDate(o.month+'-01'), 'monthly') : (o.probability*100).toFixed(t.market ? 1 : 0)+'%');
          if (history.childNodes.length) history.append('→');
          history.append(h('a', {href:o.url}, [h('small',{text:o.asof}), String(value)]));
        }
        const extra = [];
        if (t.market && t.checked) extra.push(detail('Market checked '+t.checked+' · Showing up to three recent readings. Full history in the download.'));
        $('#tracks').append(h('article', null, [
          h('div',{class:'xp-label', text:t.family+' · '+t.source+' · '+t.kind}),
          h('h3',{text:t.target}), h('strong',{text:t.measure}), history,
          h('p',{text:t.definition}), detail(t.note), ...extra
        ]));
      }
    }
    family.onchange = kind.onchange = render;
    render();
  }

  function plot(parent, title, points, format, domain, cadence='monthly') {
    const box = h('div',{class:'bx-chart'}), read = h('p',{class:'xp-read'});
    parent.append(read, box);
    const lines = [];
    for (const p of points) {
      if (!lines.length || p.seg !== lines.at(-1).seg) {
        lines.push({id:'segment'+lines.length, label:'', seg:p.seg, pts:[], width:2});
      }
      lines.at(-1).pts.push(p);
    }
    function show(p) {
      read.textContent = (cadence === 'monthly' ? C.periodLabel(p.t, cadence) : C.dateLabel(p.t))+' · '+C.fmtValue(p.v, format);
    }
    show(points.at(-1));
    B.mount(box, (width,height) => {
      const r = B.chart(lines, {width,height,fmt:format,domain,zero:true,ariaLabel:title});
      r.onRead = (t,rows) => show(t == null || !rows.length ? points.at(-1) : rows[0].p);
      return r;
    });
  }

  function attention(data) {
    const topic = $('#topic'), article = $('#article');
    for (const name of Object.keys(data.topics)) topic.add(new Option(name,name));
    function views() {
      const s = data.topics[topic.value].series[article.selectedIndex];
      const parent = $('#views');
      parent.replaceChildren();
      plot(parent,s.article+' · Wikipedia views',s.points.map(([month,v])=>({t:C.parseDate(month+'-01'),v})),{kind:'number',decimals:0});
      parent.append(link(s.url,'Wikimedia page views · CC0'), ' · Snapshot '+data.asof);
    }
    function render() {
      const group = data.topics[topic.value];
      article.replaceChildren(...group.series.map(s=>new Option(s.article,s.article)));
      views();
      const table = h('table'), head = table.createTHead().insertRow();
      head.append(h('th',{scope:'col',text:'Search term'}));
      for (const s of data.sources) head.append(h('th',{scope:'col'},[link(s.url,s.name),h('br'),s.n.toLocaleString('en-US')+' items',h('br'),h('small',{text:s.retrieved || s.checked || data.asof})]));
      const body = table.createTBody();
      for (const term of group.terms) {
        const row = body.insertRow();
        row.append(h('th',{scope:'row'},[link('https://trends.google.com/trends/explore?date=today%205-y&q='+encodeURIComponent(term),term)]));
        for (const s of data.sources) row.insertCell().textContent = s.terms[term] || 0;
      }
      const total = table.createTFoot().insertRow();
      total.append(h('th',{scope:'row',text:'Any term'}));
      for (const s of data.sources) total.insertCell().textContent = s.groups[topic.value] || 0;
      $('#mentions').replaceChildren(table);
      const feed = data.trends;
      if (feed?.samples.length) {
        const last = feed.samples.at(-1);
        const hits = group.terms.filter(term=>last.terms[term]);
        const seen = feed.samples.filter(row=>group.terms.some(term=>row.terms[term])).length;
        $('#trending-now').replaceChildren(
          link(feed.url, 'US feed'), ' · '+last.checked.slice(0,16).replace('T',' ')+' UTC. ',
          hits.length ? 'Matched '+hits.join(', ')+'. ' : 'No '+topic.value.toLowerCase()+' terms matched the '+last.n+' trending searches. ',
          'Days with a match for this topic: '+seen+' of '+feed.samples.length+' sampled.'
        );
      } else $('#trending-now').textContent = 'No feed samples available.';

    }
    topic.onchange = render;
    article.onchange = views;
    render();
  }

  async function comparison() {
    if (!await FI.loadCore({series:false})) throw Error('Registry');
    await FI.loadSeries(ids);
    const labels = ['Capability · Epoch index points','Expectations · US firms planning AI use within six months',
      'Attention · AGI article views','Response · US bills and resolutions naming AI'];
    const notes = ['Epoch may revise earlier scores.', 'Survey wording changed in November 2025 and October 2026. Gaps separate the questions.',
      'English Wikipedia user views.', 'Introductions with “artificial intelligence” in the official or bill-level short title.'];
    const series = ids.map(id=>FI.store.series[id]);
    const points = series.map(s=>C.cleanPoints(s).filter(p=>p.v != null && !p.partial && p.t >= Date.UTC(2023,1,1)));
    const domain = [Date.UTC(2023,1,1),Math.max(...points.map(ps=>ps.at(-1).t))];
    series.forEach((s,i)=>{
      const card = h('article',null,[h('h3',{text:labels[i]})]);
      $('#timelines').append(card);
      plot(card,labels[i],points[i],s.format,domain,s.cadence);
      card.append(detail(notes[i]),link('series.html?id='+ids[i],'Full series and methods'));
    });
  }

  $('#csv').onchange = async function () {
    const parent = $('#trends'), status = $('#csv-status'), file = this.files[0];
    parent.replaceChildren();
    status.textContent = '';
    if (!file) return;
    try {
      if (file.size > 500000) throw Error();
      const rows = (await file.text()).trim().split(/\r?\n/);
      const start = rows.findIndex(line=>/^(Month|Week|Day),[^,]+$/.test(line));
      if (start < 0 || rows.length < start+3) throw Error();
      const title = rows[start].split(',')[1];
      const pts = [];
      for (const line of rows.slice(start+1)) {
        const m = /^(\d{4}-\d\d(?:-\d\d)?),(\d{1,3})$/.exec(line.trim());
        if (!m || +m[2]>100) throw Error();
        const t = C.parseDate(m[1].length===7 ? m[1]+'-01' : m[1]);
        if (t == null || (pts.length && pts.at(-1).t>=t)) throw Error();
        pts.push({t,v:+m[2]});
      }
      status.textContent = title+' · Google Trends index, 0–100 · local file';
      plot(parent,title,pts,{kind:'number',decimals:0},null,rows[start].startsWith('Month')?'monthly':'daily');
    } catch {
      status.textContent = 'Use an English single-term CSV with increasing dates and whole numbers from 0 to 100. Values below 1 marked <1 cannot be plotted.';
    }
  };

  function failed(id) {
    return () => $(id).replaceChildren(h('p',{role:'alert',text:'Could not load this section. Reload or check the source files below.'}));
  }
  Promise.all([
    FI.loadJSON('data/analysis/intelligence-forecasts.json').then(tracker).catch(failed('#tracks')),
    FI.loadJSON('data/analysis/expectations.json').then(attention).catch(failed('#views')),
    comparison().catch(failed('#timelines'))
  ]).then(()=>{
    B.jump([{id:'tracker',label:'Forecasts'},{id:'attention',label:'Attention'},{id:'comparison',label:'Timelines'},{id:'sources',label:'Sources'}]);
    B.ready();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  });
})();

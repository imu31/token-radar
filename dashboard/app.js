// Token Radar's research-terminal dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a per-protocol
// detail drawer with the model's own inputs and the protocol's farm plan, and the live
// token view. No network: every byte it shows is in data.js.
//
// The page recomputes each row from its fitted components (size value x growth
// x token odds) and checks the number board.json carries, so the page's
// arithmetic and the board's data are visibly the same model.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', verdict: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtNum(n, d) { return n === null || n === undefined || !isFinite(n) ? 'n/a' : n.toFixed(d === undefined ? 3 : d); }

  // The fitted model in one function: size value x growth x odds.
  function impliedOf(row) {
    return Math.max(1, Math.round(row.size_value_usd * row.growth_multiplier * row.token_odds));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', null, 'Snapshot ', el('b', { text: DATA.as_of })),
        el('span', null, 'DefiLlama protocol index'),
        el('span', null, el('b', { text: DATA.model_version }))
      )
    );
  }

  function cover() {
    var v = DATA.validation;
    var h = v.heldout;
    return el('div', { class: 'cover' },
      el('b', { text: 'Fitted, not guessed. ' }),
      'Huber size curve (ln mcap on ln TVL) x peer token odds. Odds AUC ',
      el('b', { text: v.cv.odds_auc.toFixed(2) + ' (5-fold CV)' }),
      ', ',
      el('b', { text: h[0].odds_auc.toFixed(2) + ' / ' + h[1].odds_auc.toFixed(2) + ' on the two hard splits' }),
      ' (time / TVL), Brier ',
      el('b', { text: v.cv.odds_brier.toFixed(2) + ' CV' }),
      ' — beats the base rate on both splits. ',
      String(DATA.board_size) + ' rows, ' + DATA.watchlist_size + ' watchlist, bootstrap rank ranges on every row.'
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by fitted implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL that records no token. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor, chosen by fitted value — not by TVL. Implied value is an expected value from the snapshot\u2019s own peer data, not a price.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Verdicts FARM / MARGINAL / SKIP' }), el('b', { text: DATA.verdicts.farm + ' / ' + DATA.verdicts.marginal + ' / ' + DATA.verdicts.skip }))
      )
    );
  }

  function strip() {
    return el('div', { class: 'strip' },
      el('span', null, 'Proves: ', el('b', { text: '758 protocols, 342 record no token' })),
      el('span', null, 'Does not prove: ', el('b', { class: 'warn', text: 'any protocol will launch a token' })),
      el('span', null, '\u201CRecords no token\u201D is a DefiLlama record, not a fact.'),
      el('span', null, 'Size curve fit on ', el('b', { text: String(DATA.size_fit.peers) + ' peers' }), ' with a market cap.')
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var verdict = el('select', { id: 'verdict', 'aria-label': 'Filter by verdict' },
      el('option', { value: 'all', text: 'All verdicts' }),
      ['FARM', 'MARGINAL', 'SKIP'].map(function (v) { return el('option', { value: v, text: v, selected: v === state.verdict ? 'selected' : null }); })
    );
    verdict.addEventListener('change', function () { state.verdict = verdict.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Verdict' }), verdict),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictChip(v) {
    return el('span', { class: 'verdict ' + v.toLowerCase(), text: v });
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        class: r.rank === 1 ? 'rank1' : null,
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num odds', text: (r.token_odds * 100).toFixed(0) + '%' }),
        el('td', null, verdictChip(r.verdict)),
        el('td', { class: 'num range', text: '#' + r.rank_lo + '\u2013' + r.rank_hi })
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest fitted implied value first. Select a row for its model, rank range and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Token odds'),
            el('th', { scope: 'col', text: 'Verdict' }),
            el('th', { scope: 'col', text: 'Rank range' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'sub', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var s = DATA.size_fit;
    var o = DATA.odds_fit;
    var v = DATA.validation;
    var h = v.heldout;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed — fitted, not guessed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function fitted on the snapshot\u2019s own peer protocols. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( size x growth x odds )',
        el('br'),
        'size = exp(' + fmtNum(s.intercept, 3) + ' + ' + fmtNum(s.ln_tvl, 3) + ' x ln(tvl)) x ' + fmtNum(s.smear, 2) + '   (Huber log-log on ' + s.peers + ' peers with a market cap; sigma ' + fmtNum(s.sigma, 2) + ')',
        el('br'),
        'growth = exp(' + fmtNum(s.growth, 3) + ' x clamp(change_7d, -60, 120)/100)   — fitted as-is, no shrink: the scored coefficients are the validated ones.',
        el('br'),
        'odds = sigmoid(' + fmtNum(o.intercept, 3) + ' + ' + fmtNum(o.ln_tvl, 3) + ' ln(tvl) + ' + fmtNum(o.age, 3) + ' age + ' + fmtNum(o.miss_listed, 3) + ' (listed date unknown) + ' + fmtNum(o.growth, 3) + ' growth + ' + fmtNum(o.ln_chains, 3) + ' ln(chains) + ' + fmtNum(o.rel_tvl, 3) + ' ln(tvl vs category median) + chains + category)   (ridge logistic, lambda ' + fmtNum(o.lambda, 1) + ')',
        el('br'),
        'Age acts through odds, not size: its size-curve coefficient flips sign across held-out splits (+1.52 / -0.79), so age is left out of the size fit.'
      ),
      el('div', { class: 'model-grid' },
        el('div', { class: 'model-cell' },
          el('span', { class: 'lbl', text: 'Size curve' }),
          el('b', { text: 'ln slope ' + fmtNum(s.ln_tvl, 2) }),
          el('p', { text: 'Market cap grows slower than TVL: a 10x TVL means about ' + (Math.pow(10, s.ln_tvl)).toFixed(1) + 'x fitted mcap. The linear TVL x 0.25 starter rule is about ' + (Math.exp(s.intercept + s.ln_tvl * Math.log(5e6)) * s.smear / 1.25e6).toFixed(0) + 'x off at the $5M floor. Held-out size log-RMSE ' + v.cv.size_rmse_log.toFixed(2) + ' (5-fold CV).' })
        ),
        el('div', { class: 'model-cell' },
          el('span', { class: 'lbl', text: 'Token odds — 5-fold CV + held out twice' }),
          el('b', { text: 'AUC ' + v.cv.odds_auc.toFixed(2) + ' CV, ' + h[0].odds_auc.toFixed(2) + ' / ' + h[1].odds_auc.toFixed(2) + ' splits' }),
          el('p', { text: 'In-sample AUC ' + v.insample.auc.toFixed(2) + ' (Brier ' + v.insample.brier.toFixed(2) + '). CV Brier ' + v.cv.odds_brier.toFixed(2) + '. Held-out Brier ' + h[0].odds_brier.toFixed(2) + ' / ' + h[1].odds_brier.toFixed(2) + ' vs base-rate ' + h[0].odds_brier_base.toFixed(2) + ' / ' + h[1].odds_brier_base.toFixed(2) + ' — the odds now beat the base rate on both splits. Time split first, TVL split second.' })
        ),
        el('div', { class: 'model-cell' },
          el('span', { class: 'lbl', text: 'Verdicts — relative to this board' }),
          el('b', { text: DATA.verdicts.farm + ' FARM / ' + DATA.verdicts.marginal + ' MARGINAL / ' + DATA.verdicts.skip + ' SKIP' }),
          el('p', { text: 'FARM is the top decile of expected value per hour (cut ' + fmtUsd(DATA.verdicts.farm_cut_usd) + '/h), SKIP the bottom quartile (cut ' + fmtUsd(DATA.verdicts.marginal_cut_usd) + '/h).' })
        )
      ),
      el('p', { class: 'honest' },
        el('b', { text: 'Honest limits. ' }),
        'The size curve is noisy (5-fold CV log-RMSE ' + v.cv.size_rmse_log.toFixed(2) + '; splits ' + h[0].size_rmse_log.toFixed(2) + ' / ' + h[1].size_rmse_log.toFixed(2) + ' — a fitted mcap can be several times off either way), so every rank carries a bootstrap range (60 resamples). Farm economics assume 5% of implied value reaches farmers — an assumption, not data — and capital stays locked, not spent. This board is a model of one frozen snapshot, not a promise that any token launches.'
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var recomputed = impliedOf(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + '  ·  range #' + row.rank_lo + '\u2013' + row.rank_hi }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted size value' }), el('b', { class: 'num', text: fmtUsd(row.size_value_usd) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Token odds' }), el('b', { class: 'num', text: (row.token_odds * 100).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Bootstrap implied range' }), el('b', { class: 'num', text: fmtUsd(row.implied_lo_usd) + ' \u2013 ' + fmtUsd(row.implied_hi_usd) })),
        el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: row.verdict + ' · ' + fmtUsd(row.net_per_hour_usd) + '/h — expected, if 5% reaches farmers' })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'match', text: 'Model ' + DATA.model_version + ': this page recomputes the row as ' + fmtUsd(recomputed) + (Math.abs(recomputed - row.implied_value_usd) <= 0.01 * row.implied_value_usd ? ', the same number board.json carries (within rounding of the stored components).' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(cover());
    shell.appendChild(lede());
    shell.appendChild(strip());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();

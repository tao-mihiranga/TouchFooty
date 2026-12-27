import {
  CLUBS, MATCH_LENGTHS, DIFFICULTY, COMPETITIONS, findCompetition,
  formatClock, HALF_W, TRY_END, MAX_TOUCHES,
} from '../sim/constants.js';
import { clubParts, initials, hexToInt, intToHex } from '../sim/teams.js';

const hex = (c) => '#' + c.toString(16).padStart(6, '0');

export class UI {
  constructor(root) {
    this.root = root;
    this.settings = {
      club: 0, opponent: 1, difficulty: 'normal', length: 'quick',
      mode: 'single', competition: 'twc', compName: '', rounds: 0,
      tutorial: true, coach: true,
      teams: { home: {}, away: {} },
    };
    this.cameras = ['Broadcast', 'Behind ball', 'Chase cam', 'High wide', 'Sideline', 'Orbit'];
    this.restorePrefs();
    this.camIndex = 0;
    this.flashEl = null;
    this.tickerEl = null;
    this.build();
  }

  build() {
    this.root.innerHTML = `
      <div class="hud" id="hud">
        <div class="comp-chip hidden" id="compChip"><span id="compChipText"></span></div>
        <div class="rotate-hint">↻ Turn your phone sideways for the widest view</div>
        <div class="scorebug" id="scorebug">
          <div class="team home">
            <div class="crest" id="crestHome">SYD</div>
            <div class="names"><span class="city" id="cityHome">Sydney</span><span class="club" id="clubHome">Sabres</span></div>
            <div class="score" id="scoreHome">0</div>
          </div>
          <div class="clockbox" id="clockbox">
            <div class="clock" id="clock">2:00</div>
            <div class="half" id="half">1st half</div>
          </div>
          <div class="team away">
            <div class="crest" id="crestAway">BRI</div>
            <div class="names"><span class="city" id="cityAway">Brisbane</span><span class="club" id="clubAway">Bandits</span></div>
            <div class="score" id="scoreAway">0</div>
          </div>
        </div>

        <div class="ticker" id="ticker"></div>

        <div class="touchbar">
          <div class="row">
            <span class="label">Touches</span>
            <span class="count" id="touchCount">1 / 6</span>
          </div>
          <div class="pips" id="pips"></div>
          <div class="stam">
            <span class="label">Stamina</span>
            <div class="stam-track"><i id="stamBar"></i></div>
          </div>
          <div class="poss" id="poss"><span class="dot"></span><span id="possText">Your ball</span></div>
        </div>

        <div class="hint" id="hint"></div>

        <div class="coach hidden" id="coach"><kbd id="coachKey">Q</kbd><span id="coachText"></span></div>

        <button class="recentre hidden" id="btnRecentre">⌖ Recentre view</button>

        <div class="freeze hidden" id="freeze">
          <div class="freeze-card">
            <div class="freeze-badge">❚❚ Paused</div>
            <div class="freeze-actions">
              <button class="btn-primary slim" id="frzResume">Resume</button>
              <button class="btn-ghost slim" id="frzRules">Rules &amp; controls</button>
              <button class="btn-ghost slim" id="frzQuit">Quit</button>
            </div>
            <div class="freeze-hint">Screen frozen — press <b>P</b> or <b>Esc</b> to carry on</div>
          </div>
        </div>

        <div class="minimap">
          <div class="mm-head"><span class="mm-label">Field</span><span class="cam-chip" id="camLabel">Broadcast</span></div>
          <canvas id="minimap" width="236" height="150"></canvas>
        </div>

        <div class="flash" id="flash"><div class="big" id="flashBig"></div><div class="sub" id="flashSub"></div></div>

        <div class="topright">
          <button class="icon-btn" id="btnPause" title="Pause (P)">❚❚</button>
          <button class="icon-btn" id="btnMute" title="Mute (M)">♪</button>
        </div>

        <div class="touch-controls">
          <div class="stick" id="stick"><div class="knob" id="knob"></div></div>
          <div class="action-stack">
            <button class="action secondary mini" id="btnStep">STEP</button>
            <button class="action secondary mini" id="btnDummy">DUMMY</button>
            <button class="action secondary mini" id="btnLong">LONG</button>
            <button class="action secondary mini" id="btnSwitch">SWCH</button>
          </div>
          <button class="action" id="btnAction">PASS</button>
        </div>
      </div>

      <div class="overlay" id="menu"></div>
      <div class="overlay hidden" id="pause"></div>
      <div class="overlay hidden" id="tutorial"></div>
      <div class="overlay hidden" id="series"></div>
      <div class="overlay hidden" id="fulltime"></div>
    `;

    this.hud = this.root.querySelector('#hud');
    this.menu = this.root.querySelector('#menu');
    this.pauseEl = this.root.querySelector('#pause');
    this.tutorialEl = this.root.querySelector('#tutorial');
    this.seriesEl = this.root.querySelector('#series');
    this.compChip = this.root.querySelector('#compChip');
    this.compChipText = this.root.querySelector('#compChipText');
    this.coachEl = this.root.querySelector('#coach');
    this.coachKey = this.root.querySelector('#coachKey');
    this.coachText = this.root.querySelector('#coachText');
    this.actionBtn = this.root.querySelector('#btnAction');
    this.recentreBtn = this.root.querySelector('#btnRecentre');
    if (this.recentreBtn) {
      this.recentreBtn.addEventListener('click', () => this.onRecentre && this.onRecentre());
    }
    this.freezeEl = this.root.querySelector('#freeze');
    this.freezeEl.querySelector('#frzResume').addEventListener('click', () => this.onResume && this.onResume());
    this.freezeEl.querySelector('#frzRules').addEventListener('click', () => this.onRules && this.onRules());
    this.freezeEl.querySelector('#frzQuit').addEventListener('click', () => this.onQuit && this.onQuit());
    this.fullEl = this.root.querySelector('#fulltime');
    this.flashEl = this.root.querySelector('#flash');
    this.tickerEl = this.root.querySelector('#ticker');
    this.pipsEl = this.root.querySelector('#pips');
    this.stamBar = this.root.querySelector('#stamBar');
    this.stamWrap = this.root.querySelector('.stam');
    this.camLabel = this.root.querySelector('#camLabel');
    this.mm = this.root.querySelector('#minimap').getContext('2d');

    for (let i = 0; i < MAX_TOUCHES; i++) {
      const d = document.createElement('div');
      d.className = 'pip';
      this.pipsEl.appendChild(d);
    }
    this.pips = [...this.pipsEl.children];
    this.el = {
      clock: this.root.querySelector('#clock'),
      half: this.root.querySelector('#half'),
      scoreHome: this.root.querySelector('#scoreHome'),
      scoreAway: this.root.querySelector('#scoreAway'),
      clockbox: this.root.querySelector('#clockbox'),
      touchCount: this.root.querySelector('#touchCount'),
      poss: this.root.querySelector('#poss'),
      possText: this.root.querySelector('#possText'),
      hint: this.root.querySelector('#hint'),
    };
    this.renderMenu();
    this.renderPause();
  }

  // ---------------------------------------------------------------- prefs

  // Team identity and competition choice survive a reload. Wrapped because
  // storage throws in sandboxed iframes.
  restorePrefs() {
    try {
      const raw = typeof localStorage !== 'undefined' && localStorage.getItem('tf3d.prefs');
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && p.teams) this.settings.teams = { home: p.teams.home || {}, away: p.teams.away || {} };
      if (p && typeof p.compName === 'string') this.settings.compName = p.compName;
      if (p && typeof p.competition === 'string') this.settings.competition = p.competition;
      if (p && (p.mode === 'single' || p.mode === 'comp')) this.settings.mode = p.mode;
      if (p && typeof p.coach === 'boolean') this.settings.coach = p.coach;
      if (p && typeof p.tutorial === 'boolean') this.settings.tutorial = p.tutorial;
      if (p && Number.isFinite(p.club)) this.settings.club = p.club;
      if (p && Number.isFinite(p.opponent)) this.settings.opponent = p.opponent;
    } catch (e) { /* ignore */ }
  }

  savePrefs() {
    try {
      const s = this.settings;
      localStorage.setItem('tf3d.prefs', JSON.stringify({
        teams: s.teams, compName: s.compName, competition: s.competition,
        mode: s.mode, coach: s.coach, tutorial: s.tutorial,
        club: s.club, opponent: s.opponent,
      }));
    } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- menu

  clubCard(c, i, group) {
    const sel = this.settings[group] === i ? ' sel' : '';
    const parts = clubParts(c);
    return `<button class="club-card${sel}" data-group="${group}" data-i="${i}">
      <span class="club-swatch" style="background:linear-gradient(135deg, ${hex(c.primary)} 55%, ${hex(c.secondary)} 55%)"></span>
      <span class="cn">${parts.city}<br>${parts.club}</span>
    </button>`;
  }

  kitEditor(side, club) {
    const custom = this.settings.teams[side] || {};
    const primary = intToHex(Number.isFinite(custom.primary) ? custom.primary : club.primary);
    const secondary = intToHex(Number.isFinite(custom.secondary) ? custom.secondary : club.secondary);
    const name = custom.name || '';
    const short = custom.short || '';
    const logo = custom.logo || '';
    const id = (k) => k + (side === 'home' ? 'Home' : 'Away');
    return `<div class="kit" data-side="${side}">
      <div class="kit-head">
        <span class="kit-crest" id="${id('crest')}" style="background:${hex(club.primary)};color:${hex(club.secondary)}">
          ${logo ? `<img src="${logo}" alt="">` : (custom.short || club.short)}
        </span>
        <input class="text-input" id="${id('name')}" maxlength="26" placeholder="${club.name}"
          value="${name.replace(/"/g, '&quot;')}" data-side="${side}" data-field="name">
        <input class="text-input abbr" id="${id('short')}" maxlength="4" placeholder="${initials(name || club.name)}"
          value="${short}" data-side="${side}" data-field="short">
      </div>
      <div class="kit-row">
        <label class="color-pick" title="Jersey colour">
          <input type="color" id="${id('prim')}" value="${primary}" data-side="${side}" data-field="primary">
          <span>Jersey</span>
        </label>
        <label class="color-pick" title="Trim, collar and socks">
          <input type="color" id="${id('sec')}" value="${secondary}" data-side="${side}" data-field="secondary">
          <span>Trim</span>
        </label>
        <label class="logo-btn">
          ${logo ? 'Change logo' : 'Add logo'}
          <input type="file" id="${id('logo')}"
            accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.png,.jpg,.jpeg,.webp,.heic,.heif"
            hidden data-side="${side}">
        </label>
        <button class="mini-btn" data-reset="${side}">Reset kit</button>
      </div>
    </div>`;
  }

  renderMenu() {
    const s = this.settings;
    const homeClub = CLUBS[s.club];
    const awayClub = CLUBS[s.opponent];
    const comp = findCompetition(s.competition);
    const rounds = s.rounds || comp.rounds;
    this.menu.innerHTML = `
      <div class="menu-inner">
        <div class="hero">
          <span class="eyebrow">● NRL-style Touch Football</span>
          <h1 class="title">Touch<br><span class="accent">Footy 3D</span></h1>
          <p class="subtitle">Six a side. Six touches. Roll the ball, retreat five, and find the gap.
          A full 3D game of Australian touch football built on the real rules — no kicking, no tackling, just speed, shape, sidesteps and six camera angles.</p>
          <div class="chips">
            <span class="chip">70 × 50 m field</span>
            <span class="chip">6 v 6</span>
            <span class="chip">6 touches</span>
            <span class="chip">Try = 1 point</span>
          </div>

          <div class="setup">
            <div>
              <div class="field-label">Format</div>
              <div class="seg" id="segMode">
                <button data-k="single" class="${s.mode === 'single' ? 'sel' : ''}">Single match</button>
                <button data-k="comp" class="${s.mode === 'comp' ? 'sel' : ''}">Competition</button>
              </div>
            </div>

            <div class="comp-wrap${s.mode === 'comp' ? '' : ' hidden'}" id="compWrap">
              <div class="field-label">Competition</div>
              <div class="comp-list" id="compList">
                ${COMPETITIONS.map((c) => `<button class="comp-item${c.id === comp.id ? ' sel' : ''}" data-id="${c.id}">
                  <span class="comp-dot" style="background:${c.tone}"></span>
                  <span class="comp-name">${c.name}</span>
                  <span class="comp-tag">${c.tag}</span>
                </button>`).join('')}
              </div>
              <div class="field-label" style="margin-top:12px">Name it yourself (optional)</div>
              <input class="text-input wide" id="compName" maxlength="40"
                placeholder="${comp.name}" value="${(s.compName || '').replace(/"/g, '&quot;')}">
              <div class="field-label" style="margin-top:12px">Rounds you play</div>
              <div class="seg" id="segRounds">
                ${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}" class="${rounds === n ? 'sel' : ''}">${n}</button>`).join('')}
              </div>
            </div>

            <div>
              <div class="field-label">Your club</div>
              <div class="clubs" id="clubsHome">${CLUBS.map((c, i) => this.clubCard(c, i, 'club')).join('')}</div>
              ${this.kitEditor('home', homeClub)}
            </div>

            <div>
              <div class="field-label">Opposition</div>
              <div class="clubs" id="clubsAway">${CLUBS.map((c, i) => this.clubCard(c, i, 'opponent')).join('')}</div>
              ${this.kitEditor('away', awayClub)}
            </div>

            <div>
              <div class="field-label">Difficulty</div>
              <div class="seg" id="segDiff">
                ${Object.entries(DIFFICULTY).map(([k, v]) => `<button data-k="${k}" class="${s.difficulty === k ? 'sel' : ''}">${v.label}</button>`).join('')}
              </div>
            </div>
            <div>
              <div class="field-label">Match length (each half)</div>
              <div class="seg" id="segLen">
                ${MATCH_LENGTHS.map((l) => `<button data-k="${l.id}" class="${s.length === l.id ? 'sel' : ''}">${l.label} · ${formatClock(l.seconds)}</button>`).join('')}
              </div>
            </div>

            <button class="btn-primary" id="btnStart">${s.mode === 'comp' ? 'Warm up →' : 'Tap off →'}</button>
          </div>
        </div>

        <div>
          <div class="side-card">
            <h3>The rules you'll play by</h3>
            <div class="rule-list">
              <div class="rule"><span class="n">1</span><div><b>Six touches.</b> Each set lasts six touches, then possession is handed over with a roll ball.</div></div>
              <div class="rule"><span class="n">2</span><div><b>Roll ball on the mark.</b> After a touch, stop, place the ball and roll it backwards through your legs.</div></div>
              <div class="rule"><span class="n">3</span><div><b>Retreat five metres.</b> Defenders must give the roll ball five metres (ten at a tap) and can only move once the half has the ball.</div></div>
              <div class="rule"><span class="n">4</span><div><b>Pass backwards.</b> Any pass must go behind the ball carrier — and no kicking at all.</div></div>
              <div class="rule"><span class="n">5</span><div><b>Dummy half is live bait.</b> If the half is touched with the ball, or scores, it's an instant handover.</div></div>
            </div>
          </div>
          <div class="side-card" style="margin-top:14px">
            <h3>Your skill set</h3>
            <div class="controls-grid">
              <div class="ctrl"><kbd>SPACE</kbd> pass · quick play-the-ball</div>
              <div class="ctrl"><kbd>J</kbd> long pass (hold the width)</div>
              <div class="ctrl"><kbd>Q</kbd> sidestep — wrong-foot the defender</div>
              <div class="ctrl"><kbd>E</kbd> dummy — sell the pass</div>
              <div class="ctrl"><kbd>K</kbd> dive — ground the ball on the line</div>
            </div>
          </div>
          <div class="side-card" style="margin-top:14px">
            <h3>Controls</h3>
            <div class="controls-grid">
              <div class="ctrl"><kbd>W A S D</kbd> run</div>
              <div class="ctrl"><kbd>⇧</kbd> sprint (stamina)</div>
              <div class="ctrl"><kbd>C</kbd> switch defender</div>
              <div class="ctrl"><kbd>V</kbd> camera · <kbd>1</kbd>–<kbd>6</kbd> pick</div>
              <div class="ctrl"><kbd>P</kbd> pause</div>
              <div class="ctrl"><kbd>M</kbd> mute</div>
            </div>
          </div>
        </div>

        <div class="menu-foot">
          <span>Built with three.js · Touch Football Australia 8th-edition inspired rules</span>
          <span>Best with a keyboard · touch controls supported</span>
          <span class="by">by Tao Mihiranga</span>
        </div>
      </div>
    `;

    this.menu.querySelectorAll('.club-card').forEach((el) => {
      el.addEventListener('click', () => {
        const g = el.dataset.group;
        const i = Number(el.dataset.i);
        if (g === 'club' && i === this.settings.opponent) this.settings.opponent = this.settings.club;
        if (g === 'opponent' && i === this.settings.club) this.settings.club = this.settings.opponent;
        this.settings[g] = i;
        // picking a stock club resets that side's custom kit
        this.settings.teams[g === 'club' ? 'home' : 'away'] = {};
        this.renderMenu();
      });
    });

    this.menu.querySelectorAll('#segMode button').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.mode = b.dataset.k;
        this.renderMenu();
      });
    });
    this.menu.querySelectorAll('#segRounds button').forEach((b) => {
      b.addEventListener('click', () => {
        this.settings.rounds = Number(b.dataset.n);
        this.refreshMenuSelection();
      });
    });
    const compList = this.menu.querySelector('#compList');
    if (compList) {
      compList.querySelectorAll('.comp-item').forEach((b) => {
        b.addEventListener('click', () => {
          this.settings.competition = b.dataset.id;
          this.settings.rounds = findCompetition(b.dataset.id).rounds;
          this.renderMenu();
        });
      });
    }
    const compName = this.menu.querySelector('#compName');
    if (compName) {
      compName.addEventListener('input', () => { this.settings.compName = compName.value; });
    }

    this.menu.querySelectorAll('.kit input, .kit button[data-reset]').forEach((el) => {
      if (el.tagName === 'BUTTON') {
        el.addEventListener('click', () => {
          this.settings.teams[el.dataset.reset] = {};
          this.renderMenu();
        });
        return;
      }
      const side = el.dataset.side;
      if (el.type === 'color') {
        el.addEventListener('input', () => {
          const int = hexToInt(el.value);
          this.settings.teams[side] = { ...this.settings.teams[side], [el.dataset.field]: int };
          this.refreshKitPreview(side);
        });
      } else if (el.type === 'file') {
        el.addEventListener('change', () => {
          const file = el.files && el.files[0];
          if (!file) return;
          this.readLogo(file, (dataUrl) => {
            this.settings.teams[side] = { ...this.settings.teams[side], logo: dataUrl };
            this.refreshKitPreview(side);
            this.savePrefs();
          });
        });
      } else {
        el.addEventListener('input', () => {
          const v = el.dataset.field === 'short' ? el.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : el.value;
          el.value = v;
          this.settings.teams[side] = { ...this.settings.teams[side], [el.dataset.field]: v };
          this.refreshKitPreview(side);
        });
      }
    });

    this.menu.querySelectorAll('#segDiff button').forEach((b) => {
      b.addEventListener('click', () => { this.settings.difficulty = b.dataset.k; this.refreshMenuSelection(); });
    });
    this.menu.querySelectorAll('#segLen button').forEach((b) => {
      b.addEventListener('click', () => { this.settings.length = b.dataset.k; this.refreshMenuSelection(); });
    });
    this.menu.querySelector('#btnStart').addEventListener('click', () => {
      this.savePrefs();
      const snap = {
        ...this.settings,
        teams: {
          home: { ...this.settings.teams.home },
          away: { ...this.settings.teams.away },
        },
      };
      this.onStart && this.onStart(snap);
    });
  }

  // Decode whatever the player picked (png / jpeg / webp / heic where the
  // browser supports it), square it off and keep it small so localStorage and
  // the single-file build stay sane.
  readLogo(file, done) {
    if (!/^image\//i.test(file.type || '') && !/\.(png|jpe?g|webp|heic|heif|svg)$/i.test(file.name || '')) {
      this.tick('Pick an image file (PNG, JPG, WebP or HEIC)');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => this.tick('Could not read that file');
    reader.onload = () => {
      const raw = String(reader.result);
      const img = document.createElement('img');
      img.onload = () => {
        try {
          const S = 160;
          const c = document.createElement('canvas');
          c.width = S; c.height = S;
          const g = c.getContext('2d');
          g.clearRect(0, 0, S, S);
          const scale = Math.min(S / img.width, S / img.height);
          const w = Math.max(1, img.width * scale);
          const h = Math.max(1, img.height * scale);
          g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
          done(c.toDataURL('image/png'));
        } catch (e) {
          done(raw);
        }
      };
      img.onerror = () => {
        const heic = /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
        this.tick(heic
          ? 'This browser cannot open HEIC — export it as JPG or PNG'
          : 'That image could not be opened — try PNG, JPG or WebP');
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  }

  // repaint one kit row without rebuilding the whole menu (keeps focus)
  refreshKitPreview(side) {
    const club = CLUBS[side === 'home' ? this.settings.club : this.settings.opponent];
    const custom = this.settings.teams[side] || {};
    const crest = this.menu.querySelector('#' + (side === 'home' ? 'crestHome' : 'crestAway'));
    if (crest) {
      crest.style.background = hex(Number.isFinite(custom.primary) ? custom.primary : club.primary);
      crest.style.color = hex(Number.isFinite(custom.secondary) ? custom.secondary : club.secondary);
      crest.innerHTML = custom.logo ? `<img src="${custom.logo}" alt="">` : (custom.short || club.short);
    }
  }

  refreshMenuSelection() {
    const s = this.settings;
    this.menu.querySelectorAll('.club-card').forEach((el) => {
      const on = Number(el.dataset.i) === s[el.dataset.group];
      el.classList.toggle('sel', on);
    });
    this.menu.querySelectorAll('#segDiff button').forEach((b) => b.classList.toggle('sel', b.dataset.k === s.difficulty));
    this.menu.querySelectorAll('#segLen button').forEach((b) => b.classList.toggle('sel', b.dataset.k === s.length));
    const rounds = s.rounds || findCompetition(s.competition).rounds;
    this.menu.querySelectorAll('#segRounds button').forEach((b) => b.classList.toggle('sel', Number(b.dataset.n) === rounds));
  }

  showMenu() {
    this.menu.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.fullEl.classList.add('hidden');
  }

  hideMenu() {
    this.menu.classList.add('hidden');
    this.hud.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- pause

  renderPause() {
    this.pauseEl.innerHTML = `
      <div class="panel pause-panel">
        <h2>Paused</h2>
        <p id="pauseSub">The clock is stopped. Here's the rules refresher.</p>
        <div class="pause-rules">
          <div class="rule"><span class="n">1</span><div><b>Six touches.</b> A set lasts six touches, then possession is handed over with a roll ball.</div></div>
          <div class="rule"><span class="n">2</span><div><b>Roll the ball on the mark.</b> After a touch, stop, place the ball and roll it backwards between the legs — not where the defender stood.</div></div>
          <div class="rule"><span class="n">3</span><div><b>Retreat five metres.</b> Defenders retire 5 m at a roll ball and 10 m at a tap, and may only move once the dummy half takes the ball.</div></div>
          <div class="rule"><span class="n">4</span><div><b>Pass backwards only.</b> No forward passes and no kicking — the ball must go behind the carrier.</div></div>
          <div class="rule"><span class="n">5</span><div><b>The dummy half is live bait.</b> The half cannot score, and if the half is touched in possession it is an immediate handover.</div></div>
          <div class="rule"><span class="n">6</span><div><b>Turnovers:</b> sixth touch, dummy half touched, ball to ground, into touch, or an intercept (which resets the count).</div></div>
          <div class="rule"><span class="n">7</span><div><b>Score a try.</b> Ground the ball on or over the try line without being touched — 1 point. The conceding team taps off at halfway.</div></div>
          <div class="rule"><span class="n">8</span><div><b>Touched inside 5 m?</b> You may take the roll ball back to 5 m out from the line.</div></div>
        </div>
        <div class="pause-ctl">
          <div class="ctl-col">
            <h3>Controls</h3>
            <div class="key-list">
              <span><b>W A S D</b> run</span>
              <span><b>SHIFT</b> sprint (costs stamina)</span>
              <span><b>SPACE</b> pass · quick play-the-ball</span>
              <span><b>J</b> long pass</span>
              <span><b>Q</b> sidestep · <b>E</b> dummy</span>
              <span><b>K</b> dive (touch / try line)</span>
              <span><b>C</b> switch defender · <b>V</b> camera</span>
              <span><b>Drag the pitch</b> to look around</span>
            </div>
          </div>
          <div class="ctl-col cam-col">
            <h3>Camera</h3>
            <div class="seg" id="segCam"></div>
          </div>
        </div>
        <div class="buttons">
          <button class="btn-primary" id="btnResume">Resume</button>
          <button class="btn-ghost" id="btnClose">Back to the frozen screen</button>
          <button class="btn-ghost" id="btnQuit">Quit to menu</button>
        </div>
        <div class="panel-foot"><span>Touch Footy 3D</span><span class="by">by Tao Mihiranga</span></div>
      </div>
    `;
    const segCam = this.pauseEl.querySelector('#segCam');
    if (segCam) {
      segCam.innerHTML = this.cameras.map((c, i) =>
        `<button data-i="${i}"${i === this.camIndex ? ' class="sel"' : ''}>${c}</button>`).join('');
      segCam.querySelectorAll('button').forEach((b) => {
        b.addEventListener('click', () => {
          segCam.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === b));
          this.onCamera && this.onCamera(Number(b.dataset.i));
        });
      });
    }
    this.pauseEl.querySelector('#btnResume').addEventListener('click', () => this.onResume && this.onResume());
    this.pauseEl.querySelector('#btnClose').addEventListener('click', () => this.onCloseRules && this.onCloseRules());
    this.pauseEl.querySelector('#btnQuit').addEventListener('click', () => this.onQuit && this.onQuit());
  }

  showPause(show) {
    this.pauseEl.classList.toggle('hidden', !show);
  }

  showFreeze(show) {
    if (this.freezeEl) this.freezeEl.classList.toggle('hidden', !show);
  }

  // the big touch button says what it will do right now
  setActionLabel(text) {
    if (!this.actionBtn || !text || this.actionBtn.textContent === text) return;
    this.actionBtn.textContent = text;
  }

  showRecentre(show) {
    if (this.recentreBtn) this.recentreBtn.classList.toggle('hidden', !show);
  }

  showFullTime(match, handlers) {
    const [a, b] = match.teams;
    const win = match.score[0] === match.score[1] ? 'Draw' : (match.score[0] > match.score[1] ? a.club.name : b.club.name) + ' win';
    const rows = [
      ['Tries', `${match.stats.tries[0]} — ${match.stats.tries[1]}`],
      ['Touches', `${match.stats.touches[0]} — ${match.stats.touches[1]}`],
      ['Passes', `${match.stats.passes[0]} — ${match.stats.passes[1]}`],
      ['Handovers', `${match.stats.handovers[0]} — ${match.stats.handovers[1]}`],
      ['Intercepts', `${match.stats.intercepts[0]} — ${match.stats.intercepts[1]}`],
      ['Metres', `${match.stats.metres[0].toFixed(0)}m — ${match.stats.metres[1].toFixed(0)}m`],
    ];
    this.fullEl.innerHTML = `
      <div class="panel">
        <h2>Full time</h2>
        <p>${win}</p>
        <div class="final-score">
          <div class="fs-team">
            <div class="crest" style="background:${hex(a.club.primary)};color:${hex(a.club.secondary)}">${a.club.short}</div>
            <div class="fs-score">${match.score[0]}</div>
            <div class="fs-name">${a.club.name}</div>
          </div>
          <div class="fs-dash">–</div>
          <div class="fs-team">
            <div class="crest" style="background:${hex(b.club.primary)};color:${hex(b.club.secondary)}">${b.club.short}</div>
            <div class="fs-score">${match.score[1]}</div>
            <div class="fs-name">${b.club.name}</div>
          </div>
        </div>
        <div class="stat-rows">
          ${rows.map(([k, v]) => `<div class="stat-row"><span>${k}</span><span>${v}</span></div>`).join('')}
        </div>
        <div class="buttons">
          <button class="btn-primary" id="btnAgain">Play again</button>
          <button class="btn-ghost" id="btnMenu">Change setup</button>
        </div>
        <div class="panel-foot"><span>Touch Footy 3D</span><span class="by">by Tao Mihiranga</span></div>
      </div>
    `;
    this.fullEl.classList.remove('hidden');
    this.fullEl.querySelector('#btnAgain').addEventListener('click', () => handlers.again());
    this.fullEl.querySelector('#btnMenu').addEventListener('click', () => handlers.menu());
  }

  hideFullTime() { this.fullEl.classList.add('hidden'); }

  setClubs(home, away) {
    const parts = { Home: clubParts(home), Away: clubParts(away) };
    const set = (id, c) => {
      const el = this.root.querySelector('#' + id);
      if (el) el.textContent = c;
    };
    for (const [side, club] of [['Home', home], ['Away', away]]) {
      const crest = this.root.querySelector('#crest' + side);
      if (crest) {
        crest.style.background = hex(club.primary);
        crest.style.color = hex(club.secondary);
        crest.innerHTML = club.logo
          ? `<img src="${club.logo}" alt="${club.short}">`
          : club.short;
      }
      set('city' + side, parts[side].city);
      set('club' + side, parts[side].club);
    }
  }

  flash(big, sub = '', kind = '') {
    this.flashEl.className = 'flash';
    // restart animation
    void this.flashEl.offsetWidth;
    this.root.querySelector('#flashBig').textContent = big;
    this.root.querySelector('#flashSub').textContent = sub;
    this.flashEl.classList.add('show');
    if (kind) this.flashEl.classList.add(kind);
  }

  tick(text) {
    const el = document.createElement('div');
    el.className = 'tick';
    el.textContent = text;
    this.tickerEl.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    while (this.tickerEl.children.length > 3) this.tickerEl.firstChild.remove();
  }

  setCamera(name) {
    if (this.camLabel) this.camLabel.textContent = name;
  }

  setCameraList(list, index) {
    this.cameras = list;
    this.camIndex = index;
  }

  updateStamina(player) {
    if (!this.stamBar) return;
    const max = player && player.staminaMax ? player.staminaMax : 100;
    const v = player ? Math.max(0, Math.min(1, player.stamina / max)) : 1;
    this.stamBar.style.width = (v * 100).toFixed(1) + '%';
    if (this.stamWrap) {
      this.stamWrap.classList.toggle('low', v < 0.25);
      this.stamWrap.classList.toggle('mid', v >= 0.25 && v < 0.55);
    }
  }

  updateHint(match) {
    const el = this.el.hint;
    if (!el) return;
    const attacking = match.possession === match.humanTeam;
    const dh = match.ball.carrier && match.ball.carrier.isDummyHalf;
    if (match.state !== 'live' && match.state !== 'setpiece') {
      el.innerHTML = '';
      return;
    }
    if (attacking) {
      const nearLine = Math.abs(match.ball.z) > 26;
      el.innerHTML = dh
        ? `<span class="key"><b>SPACE</b> pass off the half</span><span class="key"><b>J</b> long ball</span><span class="key">Don't get touched!</span>`
        : nearLine
          ? `<span class="key"><b>K</b> dive for the line</span><span class="key"><b>Q</b> step</span><span class="key"><b>E</b> dummy</span>`
          : `<span class="key"><b>SPACE</b> pass</span><span class="key"><b>Q</b> step</span><span class="key"><b>E</b> dummy</span><span class="key"><b>⇧</b> sprint</span>`;
    } else {
      el.innerHTML = `<span class="key"><b>SPACE</b> dive on the ball</span><span class="key"><b>C</b> switch defender</span><span class="key"><b>⇧</b> sprint</span>`;
    }
  }

  update(match, dt) {
    // clock + scores
    this.el.clock.textContent = formatClock(match.timeLeft);
    this.el.half.textContent = match.half === 1 ? '1st half' : '2nd half';
    this.el.scoreHome.textContent = match.score[0];
    this.el.scoreAway.textContent = match.score[1];
    this.el.clockbox.classList.toggle('low', match.timeLeft < 30);
    this.el.touchCount.textContent = `${Math.min(match.touches, MAX_TOUCHES)} / ${MAX_TOUCHES}`;
    this.pips.forEach((p, i) => {
      p.className = 'pip';
      if (i < match.touches) p.classList.add('on');
      if (i === MAX_TOUCHES - 1 && match.touches >= MAX_TOUCHES - 1) p.classList.add('last');
    });
    const poss = this.el.poss;
    const mine = match.possession === match.humanTeam;
    poss.classList.toggle('defend', !mine);
    this.el.possText.textContent = mine ? 'Your ball' : 'Defending';
    this.updateHint(match);
    this.updateStamina(match.controlled);
    this.drawMinimap(match);
  }

  drawMinimap(match) {
    const g = this.mm;
    const W = 236, H = 150, pad = 9;
    g.clearRect(0, 0, W, H);
    // turf
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1d5c34');
    grad.addColorStop(1, '#164a2a');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    const mx = (x) => pad + ((x + HALF_W) / (HALF_W * 2)) * (W - pad * 2);
    const mz = (z) => pad + ((z + TRY_END) / (TRY_END * 2)) * (H - pad * 2);

    // try zones
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(mx(-HALF_W), mz(-TRY_END), W - pad * 2, mz(-35) - mz(-TRY_END));
    g.fillRect(mx(-HALF_W), mz(35), W - pad * 2, mz(TRY_END) - mz(35));

    // lines
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1;
    g.strokeRect(mx(-HALF_W), mz(-TRY_END), W - pad * 2, H - pad * 2);
    g.beginPath();
    g.moveTo(mx(-HALF_W), mz(0)); g.lineTo(mx(HALF_W), mz(0));
    g.moveTo(mx(-HALF_W), mz(-35)); g.lineTo(mx(HALF_W), mz(-35));
    g.moveTo(mx(-HALF_W), mz(35)); g.lineTo(mx(HALF_W), mz(35));
    g.stroke();

    // attack arrow (player attacks up-screen)
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath();
    g.moveTo(W / 2, 4); g.lineTo(W / 2 - 5, 12); g.lineTo(W / 2 + 5, 12);
    g.closePath();
    g.fill();

    // players
    for (const team of match.teams) {
      const col = hex(team.club.primary);
      const edge = hex(team.club.secondary);
      for (const p of team.players) {
        const x = mx(p.x), y = mz(p.z);
        g.beginPath();
        g.arc(x, y, 3.1, 0, Math.PI * 2);
        g.fillStyle = col;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = edge;
        g.stroke();
      }
    }

    // controlled ring
    if (match.controlled) {
      g.beginPath();
      g.arc(mx(match.controlled.x), mz(match.controlled.z), 6, 0, Math.PI * 2);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.stroke();
    }

    // ball
    const b = match.ball;
    g.beginPath();
    g.arc(mx(b.x), mz(b.z), 2.4, 0, Math.PI * 2);
    g.fillStyle = '#ffe066';
    g.shadowColor = '#ffe066';
    g.shadowBlur = 6;
    g.fill();
    g.shadowBlur = 0;
  }

  // ---------------------------------------------------------------- tutorial

  tutorialMoves() {
    return [
      { key: 'W A S D', touch: 'STICK', name: 'Run', when: 'W attacks the far try line. Keep the ball in front of you and pick a lane.' },
      { key: 'SPACE', touch: 'PASS', name: 'Pass backwards', when: 'When a defender closes on you. The ball must go behind the carrier — never forward.' },
      { key: 'J', touch: 'LONG', name: 'Long pass', when: 'To beat a compressed line, or to find a winger when you are down to your last touch.' },
      { key: 'Q', touch: 'STEP', name: 'Sidestep', when: 'One on one about 3 m from a defender — cut across him and go.' },
      { key: 'E', touch: 'DUMMY', name: 'Dummy', when: 'Show the ball to freeze the line, then run into the gap you just made.' },
      { key: 'K', touch: 'DIVE', name: 'Dive for the line', when: 'Inside the last five metres — a dive grounds the ball before a touch can land.' },
      { key: 'SPACE', touch: 'PLAY', name: 'Quick play-the-ball', when: 'At your own restart: play it fast and catch defenders still walking back.' },
      { key: 'SPACE', touch: 'DIVE', name: 'Dive on the loose ball', when: 'Defending — the moment the ball hits the ground near you.' },
      { key: 'C', touch: 'SWCH', name: 'Switch defender', when: 'Defending: take the defender nearest the ball, then close the space.' },
      { key: '⇧', touch: '—', name: 'Sprint', when: 'In the clear or chasing a break. It burns stamina, so pick your moment.' },
      { key: 'V', touch: '—', name: 'Camera', when: 'Any time — V cycles six angles, 1 to 6 picks one.' },
      { key: 'P / ESC', touch: '❚❚', name: 'Pause', when: 'Freezes the screen where it stands, without leaving the match.' },
    ];
  }

  tutorialTips() {
    return [
      'First set: take the tap, run straight, and pass backwards the moment the defence reaches you.',
      'You get six touches a set — use the first four to make ground, then step or dummy on the last two.',
      'No forward passes and no kicking. If there is no legal runner behind you, hold and step instead.',
      'Touched? Stop on the mark. The roll ball is played from where the touch happened, not where the defender stood.',
      'Defending: switch to the nearest defender, get square, and sprint to close the ball down.',
    ];
  }

  showTutorial(opts, handlers) {
    const comp = opts && opts.competition;
    const moves = this.tutorialMoves();
    this.tutorialEl.innerHTML = `
      <div class="panel tutorial-panel">
        <span class="eyebrow">● Warm-up</span>
        <h2>${comp ? comp.label : 'Before you tap off'}</h2>
        <p>${comp
          ? `${comp.name} — ${comp.round}. Here are the moves before your first set.`
          : 'Two minutes of touch football. These are the moves — here is what to press.'}</p>
        <div class="move-grid">
          ${moves.map((m) => `<div class="move">
            <div class="move-keys"><kbd>${m.key}</kbd><span class="touch-only">${m.touch}</span></div>
            <div class="move-text"><b>${m.name}</b><span>${m.when}</span></div>
          </div>`).join('')}
        </div>
        <div class="tut-tips">
          <h3>What to do</h3>
          ${this.tutorialTips().map((t) => `<div class="tut-tip">${t}</div>`).join('')}
        </div>
        <div class="rule"><span class="n">6</span><div><b>Six touches, then it's theirs.</b> Roll the ball backwards on the mark and the defence must retire five metres.</div></div>
        <label class="check"><input type="checkbox" id="tutCoach" ${this.settings.coach ? 'checked' : ''}> Show these key prompts during the match</label>
        <label class="check"><input type="checkbox" id="tutAlways" checked> Show this warm-up before each match</label>
        <div class="buttons">
          <button class="btn-primary" id="btnTutGo">Kick off →</button>
          <button class="btn-ghost" id="btnTutBack">Back to setup</button>
        </div>
      </div>
    `;
    this.tutorialEl.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.menu.classList.add('hidden');
    const chk = this.tutorialEl.querySelector('#tutCoach');
    const always = this.tutorialEl.querySelector('#tutAlways');
    chk.addEventListener('change', () => { this.settings.coach = chk.checked; });
    always.addEventListener('change', () => { this.settings.tutorial = always.checked; });
    this.tutorialEl.querySelector('#btnTutGo').addEventListener('click', () => {
      this.settings.coach = chk.checked;
      this.settings.tutorial = always.checked;
      this.savePrefs();
      this.hideTutorial();
      handlers && handlers.play && handlers.play({ coach: chk.checked });
    });
    this.tutorialEl.querySelector('#btnTutBack').addEventListener('click', () => {
      this.hideTutorial();
      this.showMenu();
      handlers && handlers.back && handlers.back();
    });
  }

  hideTutorial() { this.tutorialEl.classList.add('hidden'); }

  // ---------------------------------------------------------------- coach

  coach(key, text) {
    if (!this.coachEl || !this.coachKey) return;
    if (this.coachKey.textContent !== key) this.coachKey.textContent = key;
    if (this.coachText.textContent !== text) this.coachText.textContent = text;
    this.coachEl.classList.remove('hidden');
  }

  hideCoach() {
    if (this.coachEl) this.coachEl.classList.add('hidden');
  }

  // ---------------------------------------------------------------- competition

  setCompetition(label, round, rounds) {
    if (!this.compChip) return;
    if (!label) {
      this.compChip.classList.add('hidden');
      return;
    }
    this.compChip.classList.remove('hidden');
    this.compChipText.textContent = rounds > 1 ? `${label} · Round ${round} of ${rounds}` : label;
  }

  showSeries(data, handlers) {
    const { title, round, rounds, results, done, champion, yourName } = data;
    const rows = results.map((r, i) => `<div class="ser-row ${r.result.toLowerCase()}">
      <span class="ser-round">R${i + 1}</span>
      <span class="ser-opp">${r.opponent}</span>
      <span class="ser-score">${r.score}–${r.oppScore}</span>
      <span class="ser-res">${r.result}</span>
    </div>`).join('');
    const wins = results.filter((r) => r.result === 'W').length;
    this.seriesEl.innerHTML = `
      <div class="panel series-panel">
        <span class="eyebrow">● ${title}</span>
        <h2>${done ? (champion ? 'Champions' : 'Run over') : `Round ${round} of ${rounds}`}</h2>
        <p>${done
          ? (champion ? `${yourName} take it out. ${wins} win${wins === 1 ? '' : 's'} from ${results.length}.` : `${yourName} finish with ${wins} win${wins === 1 ? '' : 's'} from ${results.length}.`)
          : `${yourName} are ${wins} from ${results.length} so far.`}</p>
        <div class="ser-rows">${rows || '<div class="ser-empty">No matches played yet.</div>'}</div>
        <div class="buttons">
          <button class="btn-primary" id="btnSerNext">${done ? 'Back to setup' : 'Next match →'}</button>
          ${done ? '' : '<button class="btn-ghost" id="btnSerQuit">Change setup</button>'}
        </div>
      </div>
    `;
    this.seriesEl.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.seriesEl.querySelector('#btnSerNext').addEventListener('click', () => {
      this.hideSeries();
      handlers && handlers.next && handlers.next();
    });
    const quit = this.seriesEl.querySelector('#btnSerQuit');
    if (quit) quit.addEventListener('click', () => { this.hideSeries(); handlers && handlers.menu && handlers.menu(); });
  }

  hideSeries() { this.seriesEl.classList.add('hidden'); }

}

// 无尽抵御的音效：全部用已有的声音调音高和音量，不加新素材。方法名对应 js/sim/siege.js 的事件，混进 GameAudio。
export const siegeSounds = {
  on_gunFire(e) { const mine = this._mine(e.p); this._at(e.slot === 8 ? 'explode' : 'throw', e.x, e.y, e.z, { g: (e.slot === 8 ? 0.45 : 0.5) * (mine ? 1 : 0.55), cat: mine ? 'me' : 'shot', ref: 8, far: 60, rate: (e.slot === 8 ? 1.7 : 1.35) * (0.96 + Math.random() * 0.08) }); this.heat = Math.min(1, this.heat + 0.004); },
  on_overheat(e) { if (this._gunMine(e.gun)) this._play('need', { g: 0.6, cat: 'me' }); },
  on_mobHit(e) { if (e.by !== 0) return; this._play(e.head ? 'headmark' : 'hitmark', { g: 0.45, cat: 'me', rate: 0.98 + Math.random() * 0.06 }); },
  on_mobDown(e) { const boss = e.kind >= 9; this._at('poof', e.x, e.y, e.z, { g: boss ? 1.2 : 0.5, cat: 'impact', ref: 8, far: 60, rate: boss ? 0.6 : 1 + Math.random() * 0.2 }); if (e.by === 0) this._play('komark', { g: 0.4, cat: 'me' }); this.heat = Math.min(1, this.heat + 0.03); },
  on_foeHit(e) { if (e.victim === 0) this._play('hitBody', { g: 0.9, cat: 'me' }); },
  on_downed(e) { if (e.p === 0) this._play('downed', { g: 0.9, cat: 'me' }); },
  on_towerHit(e) { this._at('propBreak', e.x, e.y, e.z, { g: Math.min(0.9, 0.25 + e.dmg / 90), cat: 'impact', ref: 8, far: 60, rate: 0.8 + Math.random() * 0.1 }); },
  on_slam(e) { this._at('explode', e.x, e.y, e.z, { g: 1.1, cat: 'boom', ref: 14, far: 90, rate: 0.7 }); }, on_stomp(e) { this._at('explode', e.x, e.y, e.z, { g: 0.3, cat: 'boom', ref: 12, far: 60, rate: 0.55 }); },
  on_mix(e) { this._at('shieldBreak', e.x, e.y, e.z, { g: 0.8, cat: 'impact', ref: 10, far: 60 }); }, on_zap(e) { if (Number.isFinite(e.x)) this._at('headmark', e.x, e.y, e.z, { g: 0.5, cat: 'impact', ref: 8, far: 40, rate: 1.6 }); },
  on_laid(e) { this._at('hitSnow', e.x, e.y, e.z, { g: 0.8, cat: 'impact', ref: 8, far: 40, rate: 0.8 }); }, on_trapGo(e) { this._at('blocked', e.x, e.y, e.z, { g: 0.6, cat: 'impact', ref: 8, far: 40 }); },
  on_built() { this._play('up2', { g: 0.7, cat: 'me' }); }, on_bought(e) { if (e.p === 0) this._play('up1', { g: 0.6, cat: 'me' }); }, on_used(e) { if (e.p === 0) this._play('gift', { g: 0.7, cat: 'me' }); }, on_fix() { this._play('reload', { g: 0.5, cat: 'me' }); }, on_man(e) { if (e.p === 0) this._play('switch', { g: 0.7, cat: 'me', rate: e.on ? 0.8 : 1 }); },
  on_deny(e) { if (e.p === 0) this._play('need', { g: 0.4, cat: 'me' }); }, on_mark(e) { if (e.p === 0) this._play('ready', { g: 0.5, cat: 'me' }); },
  on_hurry() { this._play('toll', { g: 0.5, cat: 'me' }); }, on_wave() { this._play('go', { g: 0.8, cat: 'me' }); }, on_cleared() { this._play('bag', { g: 0.8, cat: 'me' }); }, on_fall(e) { void e; this._play('explode', { g: 1, cat: 'boom', rate: 0.6 }); },
  _gunMine(i) { const g = this.siegeGuns?.[i]; return !!g && g.by === 0; },
};

/* Correspondance pièces du plan ↔ lignes du tableau de zonage et couleurs de zonage (portage de correspondence_service.py, PRV69) */
'use strict';
const Z = require('../../shared/zonage');

function score(record, room) {
  const lc = v => String(v || '').trim().toLowerCase();
  const local = lc(record.local_code), label = lc(room.room_label), disp = lc(room.display_name), guess = lc(room.local_code_guess);
  const desc = lc(record.description), descGuess = lc(room.description_guess);
  const roomText = [label, disp, guess].filter(Boolean).join(' ');
  if (local && guess && local === guess) return [1.0, 'auto_local_guess_exact'];
  if (local && label && local === label) return [0.98, 'auto_room_label_exact'];
  if (local && disp && local === disp) return [0.96, 'auto_display_name_exact'];
  if (local && roomText && roomText.includes(local)) return [0.88, 'auto_local_code_contains'];
  if (desc && descGuess && desc === descGuess) return [0.72, 'auto_description_exact'];
  if (desc && descGuess && descGuess.includes(desc)) return [0.60, 'auto_description_contains'];
  return null;
}

class CorrespondenceService {
  constructor(r) { this.r = r; }   // { zonage, plans, rooms, matches, colors }
  resolveColor(record, rules) {
    rules = rules || this.r.colors.listActive();
    for (const field of Z.COLOR_FIELD_PRIORITY) {
      const value = String(record[field] || '').trim();
      if (!value) continue;
      for (const rule of rules) {
        if (String(rule.field_name || '').trim() !== field) continue;
        if (String(rule.field_value || '').trim().toLowerCase() === value.toLowerCase()) {
          return { fill_color: String(rule.fill_color || Z.FALLBACK_FILL), stroke_color: String(rule.stroke_color || Z.FALLBACK_STROKE), color_source_field: field, color_source_value: value };
        }
      }
    }
    return { fill_color: Z.FALLBACK_FILL, stroke_color: Z.FALLBACK_STROKE, color_source_field: 'default', color_source_value: 'fallback' };
  }
  records(plan) { return this.r.zonage.listRecords({ batiment: plan.batiment, niveau: plan.niveau }); }
  /* correspondances automatiques : les correspondances validées ou manuelles sont conservées */
  autoMatch(planId) {
    const plan = this.r.plans.get(planId);
    if (!plan) return [];
    const rooms = this.r.rooms.listForPlan(planId), records = this.records(plan);
    const kept = this.r.matches.list(planId).filter(m => +m.validated_by_user || m.match_status === 'manual');
    const usedRec = new Set(kept.map(m => +m.zonage_record_id)), usedRoom = new Set(kept.map(m => +m.plan_room_id));
    const out = kept.map(m => ({ zonage_record_id: m.zonage_record_id, plan_room_id: m.plan_room_id, match_status: m.match_status, score_auto: m.score_auto, match_method: m.match_method, validated_by_user: m.validated_by_user }));
    for (const room of rooms) {
      if (usedRoom.has(+room.id)) continue;
      let best = null;
      for (const rec of records) {
        if (usedRec.has(+rec.id)) continue;
        const s = score(rec, room);
        if (s && (!best || s[0] > best[0])) best = [s[0], s[1], rec];
      }
      if (!best) continue;
      usedRec.add(+best[2].id);
      out.push({ zonage_record_id: +best[2].id, plan_room_id: +room.id, match_status: 'auto', score_auto: best[0], match_method: best[1], validated_by_user: 0 });
    }
    this.r.matches.replaceForPlan(planId, out);
    return this.r.matches.list(planId);
  }
  applyColors(planId) {
    const plan = this.r.plans.get(planId);
    if (!plan) return [];
    let matches = this.r.matches.list(planId);
    if (!matches.length) matches = this.autoMatch(planId);
    const rooms = new Map(this.r.rooms.listForPlan(planId).map(x => [+x.id, x]));
    const records = new Map(this.records(plan).map(x => [+x.id, x]));
    const rules = this.r.colors.listActive();
    const updates = [];
    const linked = new Set();
    for (const m of matches) {
      const rec = records.get(+m.zonage_record_id), room = rooms.get(+m.plan_room_id);
      if (!rec || !room) continue;
      const col = this.resolveColor(rec, rules);
      updates.push(Object.assign({ id: room.id, linked_zonage_record_id: rec.id }, col));
      linked.add(+room.id);
      if (m.id != null) this.r.matches.updateColors(m.id, col);
    }
    // pièces sans correspondance : couleur par défaut, plus de lien
    for (const room of rooms.values()) if (!linked.has(+room.id)) updates.push({ id: room.id, fill_color: null, stroke_color: null, color_source_field: null, color_source_value: null, linked_zonage_record_id: null });
    this.r.rooms.bulkApplyColors(planId, updates);
    return this.r.matches.list(planId);
  }
  snapshot(planId) {
    const plan = this.r.plans.get(planId);
    if (!plan) return null;
    return { plan, records: this.records(plan), rooms: this.r.rooms.listForPlan(planId), matches: this.r.matches.list(planId) };
  }
}

module.exports = { CorrespondenceService, score };

// maple-guide 캐릭터 조회 중계 (NEXON Open API). 키는 Vercel 환경 변수 NEXON_API_KEY에만 있어요.
// Data based on NEXON Open API
const BASE = 'https://open.api.nexon.com/maplestory/v1';
const ALLOW = ['https://hbd06060-cmd.github.io'];
const wait = ms => new Promise(r => setTimeout(r, ms));

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', ALLOW.includes(origin) ? origin : ALLOW[0]);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }

  const name = String((req.query && req.query.name) || '').trim();
  if (!name || name.length > 12) { res.status(400).json({ error: '닉네임을 확인해 주세요' }); return; }
  const key = process.env.NEXON_API_KEY;
  if (!key) { res.status(500).json({ error: '서버에 API 키가 없어요' }); return; }

  const get = async p => {
    for (let t = 0; t < 4; t++) {
      const r = await fetch(BASE + p, { headers: { 'x-nxopen-api-key': key } });
      if (r.status === 429) { await wait(500 * (t + 1)); continue; }
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, j };
    }
    return { ok: false, status: 429, j: {} };
  };

  const id = await get('/id?character_name=' + encodeURIComponent(name));
  if (!id.ok || !id.j.ocid) {
    res.status(id.status === 400 ? 404 : 502).json({ error: id.status === 400 ? '그 닉네임의 캐릭터를 못 찾았어요' : '넥슨 조회가 잠시 안 돼요', code: id.j && id.j.error && id.j.error.name });
    return;
  }
  const o = id.j.ocid;
  const eps = [
    ['basic', '/character/basic'], ['hexa', '/character/hexamatrix'], ['hstat', '/character/hexamatrix-stat'],
    ['vm', '/character/vmatrix'], ['sym', '/character/symbol-equipment'],
    ['sk5', '/character/skill?character_skill_grade=5'], ['sk6', '/character/skill?character_skill_grade=6']
  ];
  const raw = {};
  for (const [k, p] of eps) { const r = await get(p + (p.includes('?') ? '&' : '?') + 'ocid=' + o); raw[k] = r.ok ? r.j : null; await wait(220); }

  const b = raw.basic || {};
  const skIcon = {};
  [raw.sk5, raw.sk6].forEach(s => ((s && s.character_skill) || []).forEach(x => { skIcon[x.skill_name] = x.skill_icon; }));
  const out = {
    name: b.character_name || name, world: b.world_name, job: b.character_class, jobLevel: b.character_class_level,
    level: b.character_level, exp: b.character_exp_rate, image: b.character_image, guild: b.character_guild_name,
    hexa: ((raw.hexa && raw.hexa.character_hexa_core_equipment) || []).map(c => ({
      type: c.hexa_core_type, name: c.hexa_core_name, level: c.hexa_core_level, event: c.hexa_core_event_level || 0,
      icon: skIcon[(c.linked_skill && c.linked_skill[0] && c.linked_skill[0].hexa_skill_id) || c.hexa_core_name] || null
    })),
    hstat: raw.hstat ? [1, 2, 3, 4].map(i => {
      const a = raw.hstat['character_hexa_stat_core' + (i > 1 ? '_' + i : '')] || [];
      const c = a[0];
      return c ? { main: c.main_stat_level, sub1: c.sub_stat_level_1, sub2: c.sub_stat_level_2, grade: c.stat_grade, mainName: c.main_stat_name } : null;
    }) : null,
    v: ((raw.vm && raw.vm.character_v_core_equipment) || []).map(c => ({
      type: c.v_core_type, name: c.v_core_name, level: c.v_core_level,
      icon: skIcon[c.v_core_name] || skIcon[String(c.v_core_name).split('/')[0].replace(/ 강화$/, '') + ' 강화'] || null
    })),
    sym: ((raw.sym && raw.sym.symbol) || []).map(s => ({
      name: s.symbol_name, level: s.symbol_level, icon: s.symbol_icon, force: s.symbol_force,
      growth: s.symbol_growth_count, need: s.symbol_require_growth_count
    })),
    t: Date.now()
  };
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=60');
  res.status(200).json(out);
};

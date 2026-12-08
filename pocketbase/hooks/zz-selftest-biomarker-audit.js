// TEMPORÁRIO (selftest da auditoria de /biomarcadores) — remover antes do commit.
// Endpoint que loga (e devolve) os nomes gravados do exame q849ci7ln8lmcmh
// com o roteamento do painel aplicado, para conferência da contagem por grupo.
// A saída também vai para o log de hooks (AUDIT_*) para leitura via list_logs.
routerAdd('GET', '/backend/v1/selftest/biomarker-audit', (e) => {
  const examId = 'q849ci7ln8lmcmh'
  const recs = $app.findRecordsByFilter(
    'profile_biomarkers',
    "source_exam = '" + examId + "'",
    'name',
    200,
    0,
  )
  const total = recs.length
  console.log('AUDIT_COUNT=' + total)

  // ---- replicação fiel do normalizeName do catálogo (src/lib/biomarkerPanels.ts)
  function normalizeName(s) {
    return (s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/µ|μ/g, 'u')
      .replace(/³/g, '3')
      .replace(/⁶/g, '6')
      .replace(/²/g, '2')
      .replace(/[^a-z0-9%]+/g, ' ')
      .trim()
  }

  // ---- aliases por marcador: chave normalizada -> nome do marcador na tela
  // (espelho MANUAL do catálogo — só os marcadores relevantes para o hemograma;
  // a fonte da verdade continua sendo src/lib/biomarkerPanels.ts)
  const ALIAS_MAP = {
    'ast tgo': 'AST (TGO)',
    tgo: 'AST (TGO)',
    got: 'AST (TGO)',
    'alt tgp': 'ALT (TGP)',
    tgp: 'ALT (TGP)',
    gpt: 'ALT (TGP)',
    'gama gt': 'Gama-GT (GGT)',
    ggt: 'Gama-GT (GGT)',
    ureia: 'Ureia (BUN)',
    creatinina: 'Creatinina',
    vcm: 'VCM',
    hcm: 'HCM',
    chcm: 'CHCM',
  }

  // ---- roteamento para grupos de laudo (espelho de RECORD_GROUP_PATTERNS)
  function recordGroupFor(key) {
    if (/urocultura|\bufc\b|coloniza|^isolado\b|^isolado\d/.test(key)) return 'Urocultura'
    if (
      /parasitolog|protozoari|helmint|entamoeb|amoeba|giardia|endolimax|oocist|quisto|^lamina\b/.test(
        key,
      )
    )
      return 'Parasitológico'
    if (
      /\burina\b|^(cor|aspecto|densidade|ph|proteina|proteinas|cetona|cetonas|nitrito|nitritos|urobilinogenio|leveduras|sedimento|sedimentoscopia|esterase leucocitaria|celulas epiteliais|muco|cilindros|cristais|bacterias)$/.test(
        key,
      )
    )
      return 'Urina tipo 1'
    return null
  }

  // ---- contagem final
  const counts = {
    'AST (TGO)': 0,
    'ALT (TGP)': 0,
    'Gama-GT (GGT)': 0,
    'Ureia (BUN)': 0,
    Creatinina: 0,
    VCM: 0,
    HCM: 0,
    CHCM: 0,
    'Urina tipo 1': 0,
    Urocultura: 0,
    Parasitológico: 0,
  }
  const outOfMap = []
  for (const r of recs) {
    const nm = r.getString('name')
    const key = normalizeName(nm)
    const g = recordGroupFor(key)
    if (g) {
      counts[g]++
      console.log('AUDIT_GROUP ' + g + ' <- ' + nm)
      continue
    }
    const alias = ALIAS_MAP[key]
    if (alias) {
      counts[alias]++
      console.log('AUDIT_MATCH ' + alias + ' <- ' + nm)
      continue
    }
    outOfMap.push(nm)
    console.log('AUDIT_OUT ' + nm)
  }
  console.log('AUDIT_TOTAL=' + total + ' MATCHED=' + (total - outOfMap.length))
  return e.json(200, { total, counts, outOfMap })
})

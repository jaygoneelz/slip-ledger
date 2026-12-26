// Agencies, programmes and building terms that stay in capitals when a name is recased.
const KEEP = new Set(
  (
    'NYC NYPD FDNY DSNY DEP DOT DDC DPR DCAS DHS DOE DOHMH HPD HRA NYCHA NYPA OCA MTA MTS CSO HVAC ADA LED CCTV CUNY SUNY ' +
    'EMS EMT ESF FY II III IV VI VII VIII IX XI XII UK MOD HMRC NHS ISTAR AUKUS NATO RAF GP HS PS JHS HQ EV PCT PCTS ' +
    'DA EC SI DOB DOC DOF DOI DCA DOP ACS DYCD NYPL BPL QPL BOE CCHR EDC SBS DOITT'
  ).split(' '),
)
const SMALL = new Set('a an and as at by for from in into of on or the to with via'.split(' '))
const STREET = new Map([
  ['ST', 'St'], ['AVE', 'Ave'], ['AV', 'Ave'], ['RD', 'Rd'], ['PL', 'Pl'], ['BLVD', 'Blvd'], ['HWY', 'Hwy'],
  ['DR', 'Dr'], ['CT', 'Ct'], ['LN', 'Ln'], ['PKWY', 'Pkwy'], ['SQ', 'Sq'], ['EXPY', 'Expy'],
])
const ORDINAL = new Set(['ST', 'ND', 'RD', 'TH'])

function recaseWord(word: string, first: boolean, prev: string, inParens: boolean): string {
  if (/[a-z]/.test(word)) return word.replace(/^Mc([A-Z])([A-Z]+)/, (_, a: string, rest: string) => `Mc${a}${rest.toLowerCase()}`)
  const core = word.replace(/[^A-Z0-9.'&/-]/g, '')
  if (!/[A-Z]/.test(core)) return word
  if (/\d/.test(core)) return word.replace(/(\d)(ST|ND|RD|TH)\b/g, (_, d: string, o: string) => d + o.toLowerCase())
  if (/^([A-Z]\.)+$/.test(core) || (inParens && core.length <= 6)) return word
  if (KEEP.has(core)) return word
  if (ORDINAL.has(core) && /\d$/.test(prev)) return word.toLowerCase()
  if (STREET.has(core)) return word.replace(core, STREET.get(core)!)
  if (/^[B-DF-HJ-NP-TV-XZ]{2,3}$/.test(core)) return word
  if (!first && SMALL.has(core.toLowerCase())) return word.toLowerCase()
  return word.toLowerCase().replace(/(^|[-/(])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase())
}

/**
 * Public datasets mix house styles. Names typed mostly in capitals are recased
 * (keeping known abbreviations), and a trailing full stop is dropped.
 */
export function tidyName(name: string): string {
  let out = name.trim().replace(/\s+/g, ' ')
  const upper = (out.match(/[A-Z]/g) ?? []).length
  const lower = (out.match(/[a-z]/g) ?? []).length
  if (/[A-Z]{2}/.test(out) && upper >= 3 * lower) {
    let depth = 0
    let prev = ''
    const words = out.split(' ')
    // A short agency prefix such as "BOE - " or "BKLYN DA - " stays as written.
    const dash = words.indexOf('-')
    const prefix = dash > 0 && dash <= 2 && words.slice(0, dash).every((w) => /^[A-Z]{2,5}$/.test(w)) ? dash : 0
    out = words
      .map((word, i) => {
        if (word.includes('(')) depth++
        const recased = i < prefix ? word : recaseWord(word, i === 0, prev, depth > 0)
        if (word.includes(')')) depth = Math.max(0, depth - 1)
        prev = word
        return recased
      })
      .join(' ')
  }
  return out.replace(/(?<!\b[A-Z])\.$/, '')
}

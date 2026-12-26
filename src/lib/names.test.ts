import { describe, expect, it } from 'vitest'
import { tidyName } from './names'

describe('tidyName', () => {
  it('recases names typed in capitals', () => {
    expect(tidyName('RECONSTRUCTION OF TRINITY PL')).toBe('Reconstruction of Trinity Pl')
    expect(tidyName('100 GOLD ST - BATHROOM RENOVATION')).toBe('100 Gold St - Bathroom Renovation')
    expect(tidyName('BROOKLYN SOUTH 7 AND 10 DISTRICT GARAGE ENERGY EFFICIENCY')).toBe(
      'Brooklyn South 7 and 10 District Garage Energy Efficiency',
    )
  })

  it('keeps agencies, abbreviations and bracketed codes in capitals', () => {
    expect(tidyName('NYPD - 9 NYPD SITES COMBINED')).toBe('NYPD - 9 NYPD Sites Combined')
    expect(tidyName('DCAS - HVAC UPGRADE AT 1 CENTRE ST')).toBe('DCAS - HVAC Upgrade at 1 Centre St')
    expect(tidyName('LAND INTELLIGENCE, SURVEILLANCE AND RECONNAISSANCE (ISTAR)')).toBe(
      'Land Intelligence, Surveillance and Reconnaissance (ISTAR)',
    )
    expect(tidyName('WM REPLACEMENT IN BK')).toBe('WM Replacement in BK')
    expect(tidyName('SEWER CONTRACT IN S.E. QUEENS (SECONDARY ID: HWQ1195)')).toBe('Sewer Contract in S.E. Queens (Secondary ID: HWQ1195)')
  })

  it('recases names that are mostly capitals', () => {
    expect(tidyName('DHS - ROSE McCARTHY FAMILY RESIDENCE CAMPUS (2)')).toBe('DHS - Rose McCarthy Family Residence Campus (2)')
    expect(tidyName('BOE - 5112 2nd AVE, BROOKLYN EXPANSION')).toBe('BOE - 5112 2nd Ave, Brooklyn Expansion')
    expect(tidyName('RESAMSAF-SL - In-City Dam Rehabilitation Silver Lake Reservoir')).toBe('RESAMSAF-SL - In-City Dam Rehabilitation Silver Lake Reservoir')
  })

  it('keeps agency and unit codes in capitals', () => {
    expect(tidyName('BROOKLYN DA - WAREHOUSE')).toBe('Brooklyn DA - Warehouse')
    expect(tidyName('GENERATOR - EC 97')).toBe('Generator - EC 97')
  })

  it('keeps ordinals after numbers in lower case', () => {
    expect(tidyName('E 169 TH ST STEP STREET')).toBe('E 169 th St Step Street')
    expect(tidyName("HVAC REPLACEMENT FOR 20TH AND 25TH PCTS")).toBe('HVAC Replacement for 20th and 25th PCTS')
    expect(tidyName("RODMAN'S NECK SOUND ABATEMENT")).toBe("Rodman's Neck Sound Abatement")
  })

  it('leaves mixed-case names alone apart from a trailing full stop', () => {
    expect(tidyName('This project will reconstruct the E 169th Street step street.')).toBe(
      'This project will reconstruct the E 169th Street step street',
    )
    expect(tidyName('Red Hook Recreation Area Soccer Fields 1 and 6 Reconstruction')).toBe(
      'Red Hook Recreation Area Soccer Fields 1 and 6 Reconstruction',
    )
    expect(tidyName('Works at St. Ann')).toBe('Works at St. Ann')
  })
})

export {}

type QaClinic = {
  key: string
  name: string
  slug: string
}

type RouteExpectation = {
  path: string
  landsOn?: string
  en: RegExp
  es: RegExp
}

function selectQaClinicA(): Cypress.Chainable<QaClinic> {
  return cy.readFile('../../docs/qa/dataset.json').then((dataset) => {
    const clinic = dataset.clinics.find((row: QaClinic) => row.key === 'clinicA')
    expect(clinic, 'clinic A definition').to.exist

    return cy.request('/api/clinics').then((clinicsResponse) => {
      expect(clinicsResponse.status).to.eq(200)
      const stageClinic = (clinicsResponse.body.data || []).find((row: QaClinic) => row.name === clinic.name)
      expect(stageClinic, 'clinic A in stage').to.exist

      return cy.request('POST', '/api/clinics', { clinicId: stageClinic.id }).then((selectResponse) => {
        expect(selectResponse.status).to.eq(200)
        return clinic
      })
    })
  })
}

function assertNoVisibleI18nKeys() {
  cy.document().then((doc) => {
    const text = getVisibleText(doc)
    const leakedKeys = text.match(
      /\b(?:actions|auth|booking|common|dashboard|form|marketing|navigation|patients|reports|settings|treatments)\.[a-zA-Z0-9_.-]+\b/g
    ) || []

    expect(leakedKeys.slice(0, 10), 'visible raw i18n keys').to.deep.eq([])
    expect(text, 'fatal UI text').not.to.match(
      /Application error|Unhandled Runtime Error|Hydration failed|This page could not be found|404:|500:/i
    )
  })
}

function getVisibleText(doc: Document) {
  const chunks: string[] = []

  for (const element of Array.from(doc.body.querySelectorAll<HTMLElement>('body, body *'))) {
    const style = doc.defaultView?.getComputedStyle(element)
    const rect = element.getBoundingClientRect()

    if (!style || style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
      continue
    }

    const text = element.innerText || element.textContent || ''
    if (text.trim()) chunks.push(text)
  }

  return chunks.join('\n')
}

/** The menu arrives before the page and already names every screen, so the text is looked for in the page itself */
function assertPageText(pattern: RegExp) {
  cy.get('[data-testid="app-main-content"]', { timeout: 30000 }).should(($page) => {
    expect($page[0].innerText, `text of the page ${pattern}`).to.match(pattern)
  })
}

function assertTranslatedRoute(expectation: RouteExpectation, locale: 'en' | 'es') {
  const expectedText = locale === 'en' ? expectation.en : expectation.es

  cy.switchLanguage(locale)
  cy.get('html', { timeout: 30000 }).should('have.attr', 'lang', locale)
  assertPageText(expectedText)
  cy.assertNotInSetupFlow()
  cy.assertNoHorizontalScroll()
  assertNoVisibleI18nKeys()
}

const privateRoutes: RouteExpectation[] = [
  { path: '/', en: /Dashboard|Overview/i, es: /Panel|Resumen/i },
  { path: '/patients', en: /Patients/i, es: /Pacientes/i },
  { path: '/treatments', en: /Treatments/i, es: /Tratamientos/i },
  { path: '/services', en: /Services/i, es: /Servicios/i },
  // The reports live in the tabs of the panel
  { path: '/reports', landsOn: '/', en: /Profitability|Advertising/i, es: /Rentabilidad|Publicidad/i },
  { path: '/settings/notifications', en: /Notifications|SMS|WhatsApp/i, es: /Notificaciones|SMS|WhatsApp/i },
]

describe('Stage i18n language and layout coverage', () => {
  it('keeps core private routes translated and out of setup while switching EN/ES', () => {
    cy.viewport(1366, 768)
    cy.loginAsDoctor()
    selectQaClinicA()

    for (const route of privateRoutes) {
      cy.visit(route.path)
      cy.location('pathname', { timeout: 30000 }).should('eq', route.landsOn ?? route.path)
      cy.assertNotInSetupFlow()

      assertTranslatedRoute(route, 'en')
      assertTranslatedRoute(route, 'es')
    }
  })

  it('keeps mobile private routes translated without horizontal overflow', () => {
    cy.viewport(390, 844)
    cy.loginAsDoctor()
    selectQaClinicA()

    for (const route of privateRoutes.slice(1, 4)) {
      cy.visit(route.path)
      cy.location('pathname', { timeout: 30000 }).should('eq', route.path)

      assertTranslatedRoute(route, 'en')
      assertTranslatedRoute(route, 'es')
    }
  })

  it('keeps public booking translated in EN/ES without auth state', () => {
    cy.viewport(390, 844)

    cy.readFile('../../docs/qa/dataset.json').then((dataset) => {
      const clinic = dataset.clinics.find((row: QaClinic) => row.key === 'clinicA')
      expect(clinic, 'clinic A definition').to.exist

      cy.setCookie('locale', 'en')
      cy.visit(`/book/${clinic.slug}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem('preferred-locale', 'en')
        },
      })
      cy.get('html', { timeout: 30000 }).should('have.attr', 'lang', 'en')
      cy.contains(/Select a service/i, { timeout: 30000 }).should('be.visible')
      cy.assertNoHorizontalScroll()
      assertNoVisibleI18nKeys()

      cy.setCookie('locale', 'es')
      cy.visit(`/book/${clinic.slug}`, {
        onBeforeLoad(win) {
          win.localStorage.setItem('preferred-locale', 'es')
        },
      })
      cy.get('html', { timeout: 30000 }).should('have.attr', 'lang', 'es')
      cy.contains(/Selecciona un servicio/i, { timeout: 30000 }).should('be.visible')
      cy.assertNoHorizontalScroll()
      assertNoVisibleI18nKeys()
    })
  })
})

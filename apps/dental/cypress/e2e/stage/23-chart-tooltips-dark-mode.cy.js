function selectQaClinicA() {
  cy.readFile('../../docs/qa/dataset.json').then((dataset) => {
    const clinicName = dataset.clinics.find((clinic) => clinic.key === 'clinicA')?.name

    cy.request('/api/clinics').then((clinicsResponse) => {
      expect(clinicsResponse.status).to.eq(200)
      const clinic = (clinicsResponse.body.data || []).find((item) => item.name === clinicName)
      expect(clinic).to.exist
      cy.request('POST', '/api/clinics', { clinicId: clinic.id }).its('status').should('eq', 200)
    })
  })
}

// The data of the fake clinic is from this month, and the dashboard opens in the current one.
const MONTH_WITH_DATA = Date.parse('2026-05-28T18:00:00Z')

/** The clock starts there and keeps running: a chart ignores the mouse while no time goes by. */
function startClockAt(win, moment) {
  const RealDate = win.Date
  const offset = moment - RealDate.now()
  win.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length > 0 ? args : [RealDate.now() + offset]))
    }

    static now() {
      return RealDate.now() + offset
    }
  }
}

function visitDashboardWithTheme(theme) {
  cy.visit('/', {
    failOnStatusCode: false,
    onBeforeLoad(win) {
      startClockAt(win, MONTH_WITH_DATA)
      win.localStorage.setItem('laralis-theme', theme)
    },
  })
}

function assertChartDimensions(testId) {
  cy.get(`[data-testid="${testId}"]`, { timeout: 15000 }).scrollIntoView()
  cy.get(`[data-testid="${testId}"] .recharts-wrapper`, { timeout: 15000 })
    .should('be.visible')
    .then(($wrapper) => {
      const rect = $wrapper[0].getBoundingClientRect()
      expect(rect.width, `${testId} width`).to.be.greaterThan(220)
      expect(rect.height, `${testId} height`).to.be.greaterThan(140)
    })
}

function assertChartPrimitives(testId, minCount) {
  cy.get(
    `[data-testid="${testId}"] .recharts-surface path, ` +
      `[data-testid="${testId}"] .recharts-surface rect, ` +
      `[data-testid="${testId}"] .recharts-surface line, ` +
      `[data-testid="${testId}"] .recharts-surface circle, ` +
      `[data-testid="${testId}"] .recharts-surface polygon`,
    { timeout: 15000 }
  ).should('have.length.greaterThan', minCount)
}

/** Moves over the chart until its tooltip opens: it closes when the data arrives and the chart is drawn again. */
function hoverChart(testId, tooltipId) {
  cy.get(`[data-testid="${testId}"] .recharts-surface`, { timeout: 15000 }).should(($surface) => {
    const rect = $surface[0].getBoundingClientRect()
    // Without its window, the event forgets how far the page is scrolled.
    const view = $surface[0].ownerDocument.defaultView
    const move = new view.MouseEvent('mousemove', {
      bubbles: true,
      view,
      clientX: rect.left + rect.width * 0.65,
      clientY: rect.top + rect.height * 0.45,
    })
    $surface[0].dispatchEvent(move)
    expect($surface.closest('.recharts-wrapper').find(`[data-testid="${tooltipId}"]`), 'open tooltip').to.have.length(1)
  })
}

describe('Stage chart tooltips and dark mode coverage', () => {
  it('renders overview revenue chart primitives and tooltip in light mode', () => {
    cy.viewport(1440, 900)
    cy.loginAsDoctor()
    selectQaClinicA()

    visitDashboardWithTheme('light')
    cy.get('html', { timeout: 15000 }).should('not.have.class', 'dark')
    cy.location('pathname', { timeout: 15000 }).should('eq', '/')
    cy.assertNotInSetupFlow()
    cy.contains('button[role="tab"]', /Resumen|Overview/i, { timeout: 15000 }).click()

    assertChartDimensions('revenue-chart')
    assertChartPrimitives('revenue-chart', 4)
    hoverChart('revenue-chart', 'revenue-chart-tooltip')

    cy.get('[data-testid="revenue-chart-tooltip"]', { timeout: 15000 })
      .should('be.visible')
      .and('contain.text', '$')
    cy.contains('[data-testid="revenue-chart-tooltip"]', /Ingresos|Revenue|Gastos|Expenses/i).should('be.visible')
    cy.assertNoHorizontalScroll()
  })

  it('renders marketing ROI and CAC chart tooltips with Meta Mayo values in dark mode', () => {
    cy.viewport(1440, 900)
    cy.loginAsDoctor()
    selectQaClinicA()

    visitDashboardWithTheme('dark')
    cy.get('html', { timeout: 15000 }).should('have.class', 'dark')
    cy.location('pathname', { timeout: 15000 }).should('eq', '/')
    cy.assertNotInSetupFlow()
    cy.contains('button[role="tab"]', /Marketing|Mercadotecnia/i, { timeout: 15000 }).click()
    cy.contains(/Meta Mayo/i, { timeout: 15000 }).should('be.visible')

    assertChartDimensions('channel-roi-chart')
    assertChartPrimitives('channel-roi-chart', 4)
    hoverChart('channel-roi-chart', 'channel-roi-tooltip')
    cy.get('[data-testid="channel-roi-tooltip"]', { timeout: 15000 })
      .should('be.visible')
      .and('contain.text', 'ROI')
    cy.contains('[data-testid="channel-roi-tooltip"]', /patients|pacientes|spent|gastado|revenue|ingresos/i)
      .should('be.visible')

    assertChartDimensions('cac-trend-chart')
    assertChartPrimitives('cac-trend-chart', 4)
    hoverChart('cac-trend-chart', 'cac-trend-tooltip')
    cy.contains('[data-testid="cac-trend-tooltip"]', /new patient|paciente nuevo/i, { timeout: 15000 })
      .should('be.visible')
    cy.assertNoHorizontalScroll()
  })
})

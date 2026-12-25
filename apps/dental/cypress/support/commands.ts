function isStageRun() {
  return String(Cypress.config('baseUrl') || '').includes('laralis-monorepo-preview')
}

function requiredEnv(name: string) {
  const value = Cypress.env(name)
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Missing Cypress env ${name}`)
  }
  return value
}

function envOrDefault(name: string, fallback: string) {
  const value = Cypress.env(name)
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback
}

function stageCredentials() {
  if (isStageRun()) {
    return {
      email: envOrDefault('STAGE_TEST_EMAIL', 'qa-owner@laralis.test'),
      password: envOrDefault('STAGE_TEST_PASSWORD', 'LaralisQA!2026'),
    }
  }

  return {
    email: requiredEnv('TEST_EMAIL'),
    password: requiredEnv('TEST_PASSWORD'),
  }
}

/**
 * Convex Auth replaces its refresh token on every page load, so a session saved earlier stops working.
 * Outside stage, a unique id makes each login a real one instead of restoring the saved cookies.
 */
function sessionId(...parts: unknown[]) {
  return isStageRun() ? parts : [...parts, Date.now()]
}

Cypress.Commands.add('loginAsDoctor', () => {
  const { email, password } = stageCredentials()

  cy.session(
    sessionId('doctor', Cypress.config('baseUrl'), email),
    () => {
      cy.visit('/auth/login')
      cy.get('input[type="email"]').should('be.visible').clear().type(email)
      cy.get('input[type="password"]').should('be.visible').clear().type(password, { log: false })
      cy.get('button[type="submit"]').click()
      cy.location('pathname', { timeout: 30000 }).should('not.include', '/auth/login')
      cy.assertNotInSetupFlow()
    },
    {
      validate() {
        cy.visit('/')
        cy.location('pathname', { timeout: 30000 }).should('not.match', /\/auth\/login/)
        cy.assertNotInSetupFlow()
      },
    }
  )
})

Cypress.Commands.add('loginAsStageUser', (email: string, password?: string, options?: { allowSetup?: boolean }) => {
  const resolvedPassword = password || envOrDefault('STAGE_TEST_PASSWORD', 'LaralisQA!2026')

  cy.session(
    sessionId('stage-user', Cypress.config('baseUrl'), email),
    () => {
      cy.visit('/auth/login')
      cy.get('input[type="email"]').should('be.visible').clear().type(email)
      cy.get('input[type="password"]').should('be.visible').clear().type(resolvedPassword, { log: false })
      cy.get('button[type="submit"]').click()
      cy.location('pathname', { timeout: 30000 }).should('not.include', '/auth/login')
      if (!options?.allowSetup) {
        cy.assertNotInSetupFlow()
      }
    },
    {
      validate() {
        cy.visit('/')
        cy.location('pathname', { timeout: 30000 }).should('not.match', /\/auth\/login/)
        if (!options?.allowSetup) {
          cy.assertNotInSetupFlow()
        }
      },
    }
  )
})

Cypress.Commands.add('assertNotInSetupFlow', () => {
  cy.location('pathname', { timeout: 30000 }).should((pathname) => {
    expect(pathname, 'active users must not be sent to onboarding').not.to.match(
      /^\/(?:onboarding|setup(?:\/cancel|\/resume)?)/
    )
  })
})

Cypress.Commands.add('assertAppShell', () => {
  cy.assertNotInSetupFlow()
  cy.contains(/Dashboard|Panel|Pacientes|Patients|Tratamientos|Treatments/i, { timeout: 30000 })
    .should('be.visible')
  cy.contains(/PoDent|Lara/i, { timeout: 30000 }).should('exist')
})

Cypress.Commands.add('assertNoHorizontalScroll', () => {
  cy.document().then((doc) => {
    const element = doc.documentElement
    const overflow = element.scrollWidth - element.clientWidth
    expect(overflow, 'unexpected horizontal overflow').to.be.lessThan(2)
  })
})

Cypress.Commands.add('switchLanguage', (targetLocale: 'en' | 'es') => {
  const label = targetLocale === 'en' ? /EN\s+English|English/i : /ES\s+Espa.ol|Espa.ol/i
  // The name of the button is in the language of the app, and the one of each language is not
  const switcher = '[data-testid="language-switcher"]:visible'
  const ariaLabel = targetLocale === 'en' ? /: English$/i : /: Espa.ol$/i

  cy.get(switcher).first().then(($button) => {
    const currentLabel = $button.attr('aria-label') || ''
    if (ariaLabel.test(currentLabel)) return

    cy.wrap($button).click({ force: true })
    cy.contains('[role="menuitem"]', label, { timeout: 30000 }).then(($item) => {
      ;($item[0] as HTMLElement).click()
    })
  })
  cy.location('pathname', { timeout: 30000 }).should('not.match', /\/auth\/login/)
  cy.get(switcher, { timeout: 30000 })
    .first()
    .should('have.attr', 'aria-label')
    .and('match', ariaLabel)
  cy.assertNotInSetupFlow()
})

/** Each tab stays in its own clinic, so a request alone does not change the one on screen. */
Cypress.Commands.add('openClinic', (name: string) => {
  const current = '[data-testid="current-clinic-name"]:visible'

  // The name is there before the clinics of the person, and until they arrive it does not open anything
  cy.get(`button:has(${current})`, { timeout: 30000 }).first().click()
  cy.contains('[role="menuitemradio"]', name, { timeout: 30000 }).click()
  // Changing it loads the page again. The wait goes in the last step, because that is the one Cypress repeats
  cy.get(current).first({ timeout: 30000 }).should('have.text', name)
})

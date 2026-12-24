import { html } from 'lit'
import { customElement, WebComponent } from 'solid-ui'
import { accountRegistrationUrl } from '../accountLinks'
import styles from './WelcomeView.styles.css'

import 'solid-ui/components/provider'
import 'solid-ui/components/login-button'

@customElement('questionaire-standalone-welcome-view')
export default class WelcomeView extends WebComponent {
  static styles = styles

  render () {
    return html`
      <div class="welcome-layout">
        <section class="welcome-card" aria-labelledby="welcome-heading">
          <p class="welcome-eyebrow"><span aria-hidden="true">✦</span> Solid Learn</p>
          <div class="welcome-grid">
            <div class="welcome-copy">
              <p class="welcome-kicker">A home for your learning</p>
              <h1 id="welcome-heading">Your learning deserves a place to grow.</h1>
              <p class="welcome-description">
                Log in to continue, or create a Solid account to get your own Pod:
                a personal place to store quizzes, answers, and study materials.
                Your Pod keeps your work together, and you choose what you share.
              </p>
              <div class="welcome-actions">
                <solid-ui-provider class="welcome-auth-provider">
                  <solid-ui-login-button>
                    <button class="welcome-button welcome-button-primary" type="button" slot="trigger">Log in</button>
                  </solid-ui-login-button>
                </solid-ui-provider>
                <a class="welcome-button welcome-button-secondary" href=${accountRegistrationUrl}
                  target="_blank" rel="noopener noreferrer">Create an account</a>
              </div>
              <p class="welcome-note">Already have a published questionnaire link? Open it directly.</p>
            </div>
            <div class="welcome-visual" aria-hidden="true">
              <div class="welcome-pod-card">
                <div class="welcome-pod-heading">
                  <span class="welcome-pod-mark">S</span>
                  <div><strong>Your Pod</strong><small>Your personal space</small></div>
                  <span class="welcome-pod-status">YOURS</span>
                </div>
                <div class="welcome-pod-items">
                  <div class="welcome-pod-item">
                    <span class="welcome-pod-item-icon welcome-pod-item-icon--quiz">Q</span>
                    <div><strong>Quizzes</strong><small>Create and keep learning</small></div>
                  </div>
                  <div class="welcome-pod-item">
                    <span class="welcome-pod-item-icon welcome-pod-item-icon--cards">✦</span>
                    <div><strong>Study cards</strong><small>Save what you want to remember</small></div>
                  </div>
                  <div class="welcome-pod-item">
                    <span class="welcome-pod-item-icon welcome-pod-item-icon--progress">↗</span>
                    <div><strong>Your progress</strong><small>Pick up where you left off</small></div>
                  </div>
                </div>
                <p class="welcome-pod-footer"><span></span> Stored in your own Pod</p>
              </div>
            </div>
          </div>
        </section>
        <section class="welcome-benefits" aria-label="Your learning space">
          <article><span>01</span><div><h2>Save your learning</h2><p>Keep quizzes and study materials in one place.</p></div></article>
          <article><span>02</span><div><h2>Continue anytime</h2><p>Log in to return to your work and progress.</p></div></article>
          <article><span>03</span><div><h2>Share on your terms</h2><p>Choose what you share with other people.</p></div></article>
        </section>
      </div>
    `
  }
}

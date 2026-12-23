import { describe, expect, it } from 'vitest';
import { appPage, approvalPage, loginPage, messagePage, setupPage } from '../src/page';

/** Pull the first inline <script> body out of a page. */
function scriptOf(html: string): string {
  const m = html.match(/<script>([\s\S]*)<\/script>/);
  if (!m) throw new Error('no script tag');
  return m[1];
}

describe('web pages', () => {
  it('the admin page script is valid JavaScript and has the admin tabs', () => {
    const html = appPage({ role: 'admin', signedInAs: 'workforme903@gmail.com' });
    expect(() => new Function(scriptOf(html))).not.toThrow();
    expect(html).toContain('data-role="admin"');
    expect(html).toContain('data-tab="devices"');
    expect(html).toContain('data-tab="users"');
    expect(html).toContain('data-tab="alerts"');
    expect(html).toContain('Sign in alerts');
    expect(html).toContain('What changed in the last scan');
    expect(html).toContain('Help chat');
    expect(html).toContain('Pairing code');
    // Help chat from the page carries the CSRF header.
    expect(html).toContain("'x-myguard': 'web'");
  });

  it('a normal user page has no admin tabs', () => {
    const html = appPage({ role: 'user', signedInAs: 'joshua' });
    expect(() => new Function(scriptOf(html))).not.toThrow();
    expect(html).toContain('data-role="user"');
    expect(html).not.toContain('data-tab="devices"');
    expect(html).not.toContain('data-tab="users"');
    expect(html).toContain('data-tab="dashboard"');
    expect(html).toContain('data-tab="help"');
  });

  it('the login page shows only the email/password form and no GitHub admin sign-in', () => {
    const html = loginPage({ error: 'bad' });
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('/auth/github');
    expect(html).not.toContain('not set up');
    expect(html).not.toContain('admin email');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="password"');
    expect(html).toContain('/auth/login');
    expect(html).toContain('Wrong email or password.');
    expect(html).toContain('No self sign up. User accounts are made by an admin in the admin panel.');
    const plain = loginPage({ error: null });
    expect(plain.toLowerCase()).not.toContain('github');
    expect(plain).not.toContain('/auth/github');
    expect(plain).not.toContain('Login failed');
    expect(messagePage('Title', '<bad>')).toContain('&lt;bad&gt;');
  });

  it('the set-password page and the approval page show the right forms and no GitHub link', () => {
    const setup = setupPage({ email: 'workforme903@gmail.com', error: 'short' });
    expect(setup).toContain('/auth/setup');
    expect(setup).toContain('name="repeat"');
    expect(setup).toContain('Use at least 12 characters.');
    expect(setup.toLowerCase()).not.toContain('github');
    const approval = approvalPage({
      alert: { id: 7, at: 1766500000000, email: 'workforme903@gmail.com', ip: '203.0.113.5', country: 'PK', agent: 'Chrome on Android' },
    });
    expect(approval).toContain('name="id" value="7"');
    expect(approval).toContain('value="accept"');
    expect(approval).toContain('value="refuse"');
    expect(approval).toContain('/auth/approve');
    expect(approval).toContain('203.0.113.5');
    expect(approval).toContain('Chrome on Android');
    expect(approval.toLowerCase()).not.toContain('github');
    expect(() => new Function(scriptOf(appPage({ role: 'admin', signedInAs: 'workforme903@gmail.com' })))).not.toThrow();
  });
});

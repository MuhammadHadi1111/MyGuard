import { describe, expect, it } from 'vitest';
import { appPage, loginPage, messagePage } from '../src/page';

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

  it('the login page has GitHub and username/password options and shows errors', () => {
    const html = loginPage({ github: true, error: 'bad' });
    expect(html).toContain('Sign in with GitHub');
    expect(html).toContain('/auth/login');
    expect(html).toContain('Wrong username or password.');
    const noGithub = loginPage({ github: false, error: null });
    expect(noGithub).not.toContain('/auth/github');
    expect(noGithub).toContain('not set up yet');
    expect(messagePage('Title', '<bad>')).toContain('&lt;bad&gt;');
  });
});

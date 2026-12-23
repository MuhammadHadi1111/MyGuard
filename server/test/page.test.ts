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

  it('the login page shows only the username/password form and no GitHub admin sign-in', () => {
    const html = loginPage({ error: 'bad' });
    expect(html.toLowerCase()).not.toContain('github');
    expect(html).not.toContain('/auth/github');
    expect(html).not.toContain('not set up');
    expect(html).not.toContain('admin email');
    expect(html).toContain('name="username"');
    expect(html).toContain('name="password"');
    expect(html).toContain('/auth/login');
    expect(html).toContain('Wrong username or password.');
    expect(html).toContain('No self sign up. User accounts are made by an admin in the admin panel.');
    const plain = loginPage({ error: null });
    expect(plain.toLowerCase()).not.toContain('github');
    expect(plain).not.toContain('/auth/github');
    expect(plain).not.toContain('Login failed');
    expect(messagePage('Title', '<bad>')).toContain('&lt;bad&gt;');
  });
});

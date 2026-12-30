import { brandedEmail, escapeHtml } from './email-layout';

describe('brandedEmail', () => {
  const html = brandedEmail({
    heading: 'Booking <Confirmed>',
    bodyHtml: '<p>Your package is booked.</p>',
    details: [{ label: 'Tracking number', value: 'CRD-ABC123', mono: true }],
    button: { label: 'Track your package →', url: 'https://cityriders.ng/track/CRD-ABC123?a=1&b=2' },
    note: 'Link expires soon.',
  });

  it('carries the CityRiders brand colours and name', () => {
    expect(html).toContain('#AE1805');
    expect(html).toContain('#FFB217');
    expect(html).toContain('#EFE7DC');
    expect(html).toContain('CityRiders');
    expect(html).toContain('Inter');
  });

  it('renders the details, button and note', () => {
    expect(html).toContain('CRD-ABC123');
    expect(html).toContain('Track your package →');
    expect(html).toContain('Link expires soon.');
  });

  it('escapes the heading and the button link', () => {
    expect(html).toContain('Booking &lt;Confirmed&gt;');
    expect(html).not.toContain('<Confirmed>');
    expect(html).toContain('?a=1&amp;b=2');
  });

  it('leaves out the button and details when none are given', () => {
    const plain = brandedEmail({ heading: 'Hi', bodyHtml: '<p>Hello</p>' });
    expect(plain).not.toContain('<a href');
    expect(plain).not.toContain('Tracking number');
  });
});

describe('escapeHtml', () => {
  it('escapes markup characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

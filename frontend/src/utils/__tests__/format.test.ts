import { describe, expect, it } from 'vitest';
import { stripHtml } from '../format';

describe('stripHtml', () => {
  it.each([
    ['VPN &#60;a href=&#34;https:', 'VPN'],
    ['&lt;u&gt;Link&lt;&#x2F;u&gt;', 'Link'],
    ['<p>R&amp;D &lt; 5 &amp;&amp; load &gt; 2</p>', 'R&D < 5 && load > 2'],
    ['Use <account> if x<y and z>1', 'Use <account> if x<y and z>1'],
    ['<p>See <a title="A > B" href="link">the guide</a></p>', 'See the guide'],
    ['Get IT Help: <p>VPN <a target="_blank" href="https://ex', 'Get IT Help: VPN'],
    ['Mail: &lt;p&gt;A &amp;amp; B &lt;a href=&quot;mailto:ab', 'Mail: A & B'],
    ['Load < 5% &amp; usage > 4% <team@example.org>', 'Load < 5% & usage > 4% <team@example.org>'],
    ['Not valid: &#99999999;', 'Not valid: &#99999999;'],
  ])('renders %s as text', (input, expected) => expect(stripHtml(input)).toBe(expected));

  it('removes HTML that was stored with encoded paragraph tags', () => {
    expect(stripHtml('&lt;p&gt;need help on the laptop&lt;&#x2F;p&gt;'))
      .toBe('need help on the laptop');
  });

  it('decodes regular HTML entities in plain text', () => {
    expect(stripHtml('Printer &amp; network issue')).toBe('Printer & network issue');
  });
});
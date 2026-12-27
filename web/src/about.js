// The privacy and support pages, which the App Store listing links to, and how to
// connect an AI assistant. Keep the
// privacy text true: it covers what /api/e stores (worker.js), what the pages
// load from other sites (seo.js, map.js), the iPhone app and /mcp (mcp.js).

// Public address for questions, shown on /support.
const CONTACT = 'conormccabe3@gmail.com';

// The canonical address, whichever host serves the page.
const MCP = 'https://sauna-finder.pages.dev/mcp';

export const PAGES = {
  '/privacy': {
    title: 'Privacy | Sauna Finder',
    description: 'What the Sauna Finder website and iPhone app store, and what they don\'t.',
    body: `<h1>Privacy</h1>
<p>For the Sauna Finder website and iPhone app. Last updated 27 December 2026.</p>
<p>Sauna Finder shows which London saunas have space. It has no accounts and no adverts, sets no cookies, and never sells data.</p>

<h2>The iPhone app</h2>
<ul>
  <li><strong>Usage counts:</strong> the app tells our server when you open it, which sauna you view and when you tap Book. We store the time, the sauna, whether you looked at its sessions or its busy times, whether you tapped Book for a particular session, and whether it was the first time the app was opened that day or ever. We keep these counts with no set end date.</li>
  <li>The counts don't include your name, IP address, location or any code for you or your iPhone, so we can't tell which ones came from the same person. To avoid counting you twice in a day, the app keeps the date it was last counted, only on your iPhone. You can turn the counts off in your iPhone's Settings, under Sauna Finder.</li>
  <li><strong>Location:</strong> the app asks for your approximate location only if you sort by "Nearest". It is used on your iPhone to work out distances, and is never sent to us.</li>
  <li><strong>Starred saunas</strong> are saved only on your iPhone. Deleting the app deletes them.</li>
  <li>The app asks our server for the list of saunas and their sessions. Those requests say which days you want, and nothing about you.</li>
  <li>The map comes from Apple Maps, under <a href="https://www.apple.com/legal/privacy/">Apple's privacy policy</a>.</li>
</ul>

<h2>The website</h2>
<ul>
  <li><strong>Starred saunas</strong> are saved only in your browser.</li>
  <li><strong>Visit counts:</strong> we count page views, saunas opened, filters used and booking links pressed. With each we store the time, the page, the site you came from, any campaign tags in the link you followed, your country, and whether you're on a phone or a computer. We keep these counts with no set end date.</li>
  <li>To count each visitor once a day, we turn your IP address and browser type into a scrambled code that changes every day. We store the code but not the IP address, and the code can't link one day's visit to the next.</li>
  <li><strong>Other services:</strong> every page loads its typeface from <a href="https://policies.google.com/privacy">Google Fonts</a>. The map loads from <a href="https://openfreemap.org/privacy/">OpenFreeMap</a> and the unpkg code library. Each of them receives your IP address, as any website you load does.</li>
</ul>

<h2>AI assistants</h2>
<ul>
  <li>If you <a href="/agents">connect an AI assistant</a>, it sends us what it wants to look up, such as a day, a sauna or a part of London. We use that to answer and don't store it.</li>
  <li>We don't see your conversation or who you are. The assistant's own privacy policy covers what it keeps.</li>
</ul>

<h2>Booking</h2>
<p>You book on each sauna's own website, under its own privacy policy. Links from our website, or from an assistant using it, tell the sauna that you came from Sauna Finder, but not who you are. We never see your booking or payment details.</p>

<h2>Hosting</h2>
<p>The website and the server behind the app run on Cloudflare, which processes standard request information, such as IP addresses, to deliver and protect the service.</p>

<h2>Questions</h2>
<p>See the <a href="/support">support page</a> for how to contact us.</p>

<h2>Changes</h2>
<p>If this policy changes, the date at the top will change with it.</p>`,
  },
  '/support': {
    title: 'Support | Sauna Finder',
    description: 'Help with the Sauna Finder website and iPhone app, and how to get in touch.',
    body: `<h1>Support</h1>
<p>For the Sauna Finder website and iPhone app.</p>

<h2>Contact</h2>
<p>Questions, bugs or ideas: email <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>Common questions</h2>
<h3>How do I book?</h3>
<p>Choose a sauna and a time, then tap the Book button. It opens the sauna's own site, at your session where that's possible. Check the day and time there, then pay. Sauna Finder doesn't take bookings or payments.</p>
<h3>I need to change or cancel a booking</h3>
<p>Please contact the sauna directly. We can't see or change bookings.</p>
<h3>Why does a session show space when it's full?</h3>
<p>The numbers come from each sauna's public booking page, which we check about every 15 minutes during the day, and less often for dates more than a week away, so a place can go in between. The sauna's own site is always right.</p>
<h3>Why is a sauna missing?</h3>
<p>We can only show saunas whose public booking page lets us see how many places are left. If you know one we've missed, let us know.</p>
<h3>Can I ask my AI assistant instead?</h3>
<p>Yes, if it supports MCP. See <a href="/agents">how to connect it</a>.</p>
<h3>Is Sauna Finder run by the saunas?</h3>
<p>No. It's independent and isn't affiliated with any of them.</p>`,
  },  '/agents': {
    title: 'Ask your AI assistant | Sauna Finder',
    description: 'Connect Claude, ChatGPT or another AI assistant to Sauna Finder and ask which London saunas have space.',
    body: `<h1>Ask your AI assistant</h1>
<p>Connect Sauna Finder to Claude, ChatGPT or any assistant that supports MCP, then just ask. It's free and there's no account.</p>
<p>The address to add is:</p>
<pre><code>${MCP}</code></pre>

<h2>Things to ask</h2>
<ul>
  <li>Where can two of us sauna tonight after 6, near London Bridge?</li>
  <li>When is Druid Street next free at the weekend?</li>
  <li>Which saunas have space tomorrow morning for under £20?</li>
  <li>When is Arc usually quietest?</li>
</ul>
<p>Your assistant answers with places left, prices and a link to book on the sauna's own site. It can't book or pay for you.</p>

<h2>Claude</h2>
<ol>
  <li>Open <a href="https://claude.ai/customize/connectors">Customize, then Connectors</a>.</li>
  <li>Choose <strong>Add custom connector</strong>, paste the address and choose <strong>Add</strong>. If it asks about signing in, choose <strong>No sign-in</strong>.</li>
</ol>
<p>On a Team or Enterprise plan, an owner has to add it.</p>

<h2>ChatGPT</h2>
<ol>
  <li>On the web, open <a href="https://chatgpt.com/plugins">Plugins</a>, press the plus button and choose <strong>Add custom MCP server</strong>.</li>
  <li>Name it Sauna Finder, paste the address as the server URL and set authentication to <strong>No authentication</strong>.</li>
  <li>Create it as a plugin, then install it.</li>
</ol>

<h2>Claude Code</h2>
<pre><code>claude mcp add --transport http sauna-finder ${MCP}</code></pre>

<h2>Other assistants</h2>
<p>Add the address as a remote MCP server (Streamable HTTP) with no authentication.</p>`,
  },
};

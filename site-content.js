// ═══════════════════════════════════════════════════════════════
// HOMEPAGE CONTENT YOU FILL IN — "About your coach" and "Client results"
//
// Both sections stay HIDDEN on the live site until you set ready: true.
// To see how they look while you work on them, open the homepage with
// ?draft=1 on the end:  https://thephenomregime.com/?draft=1
//
// Anything in [square brackets] is a placeholder: replace it with the
// real thing. Only use real client quotes and photos, with the client's
// permission.
// ═══════════════════════════════════════════════════════════════
const SITE_CONTENT = {

  // ── ABOUT YOUR COACH ──────────────────────────────────────────
  about: {
    ready: false,
    name: 'David Taylor',
    role: 'Founder & Head Coach',
    location: 'Sanford, Florida · Coaching online',
    // A photo of you training or coaching. Put the file in images/ and
    // write its name here, e.g. 'images/coach-david.jpg'. Leave '' to show
    // a placeholder box.
    photo: '',
    paragraphs: [
      '[Your story in 2–3 sentences: why you started training, and what changed for you. Clients buy from a person, so make it yours.]',
      '[Who you coach best and why: e.g. people who want to lose weight and build real strength without gimmicks, who are ready to put in the work.]',
      '[How you coach: what clients can expect from you week to week: structure, check-ins, honest feedback.]'
    ],
    // Certifications, education, experience. Short, one per line.
    credentials: [
      '[Certification, e.g. NASM Certified Personal Trainer]',
      '[Years coaching / clients coached]',
      '[Anything else that builds trust: specialty certs, CPR/AED, etc.]'
    ]
  },

  // ── CLIENT RESULTS / TESTIMONIALS ─────────────────────────────
  testimonials: {
    ready: false,
    items: [
      {
        quote: '[Your client’s own words about their experience and results.]',
        name: '[First name + last initial]',
        detail: '[Program · result, e.g. 8-Week Phenom Regime · down 18 lbs]',
        // optional before/after or progress photo, e.g. 'images/client-amy.jpg'
        photo: ''
      },
      {
        quote: '[Second client quote. Specific beats general: a number, a moment, a change they noticed.]',
        name: '[First name + last initial]',
        detail: '[Program · result]',
        photo: ''
      },
      {
        quote: '[Third client quote.]',
        name: '[First name + last initial]',
        detail: '[Program · result]',
        photo: ''
      }
    ]
  }
};

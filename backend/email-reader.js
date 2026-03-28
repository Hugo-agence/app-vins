// ============================================================
// email-reader.js — Lecteur IMAP pour l'agent IA
// ============================================================
// Expose deux fonctions asynchrones :
//   listEmails(options)  → liste d'emails avec métadonnées
//   readEmail(uid)       → email complet + texte des pièces jointes
//
// Utilise les variables d'environnement :
//   IMAP_HOST, IMAP_USER, IMAP_PASSWORD
//   IMAP_PORT    (défaut: 993)
//   IMAP_TLS     (défaut: true ; mettre 'false' pour désactiver)
//   IMAP_FOLDER  (défaut: INBOX)

const Imap       = require('imap');
const { simpleParser } = require('mailparser');
const pdfParse   = require('pdf-parse');

// ── Configuration ────────────────────────────────────────────

function isConfigured() {
  return !!(process.env.IMAP_HOST && process.env.IMAP_USER && process.env.IMAP_PASSWORD);
}

function getConfig() {
  if (!isConfigured()) {
    throw new Error('Configuration IMAP manquante. Définissez IMAP_HOST, IMAP_USER et IMAP_PASSWORD dans le fichier .env');
  }
  return {
    user:       process.env.IMAP_USER,
    password:   process.env.IMAP_PASSWORD,
    host:       process.env.IMAP_HOST,
    port:       parseInt(process.env.IMAP_PORT || '993', 10),
    tls:        process.env.IMAP_TLS !== 'false',
    tlsOptions: { rejectUnauthorized: false },
    connTimeout: 15000,
    authTimeout:  8000,
  };
}

// ── Utilitaires ──────────────────────────────────────────────

// Transforme un stream en Buffer
function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data',  d => chunks.push(d));
    stream.once('end', () => resolve(Buffer.concat(chunks)));
    stream.once('error', reject);
  });
}

// Ouvre une connexion IMAP, exécute `callback(imap, box)`, puis ferme
function withInbox(readOnly, callback) {
  return new Promise((resolve, reject) => {
    const config = getConfig();
    const folder = process.env.IMAP_FOLDER || 'INBOX';
    const imap   = new Imap(config);

    const done = (err, result) => {
      try { imap.end(); } catch (_) {}
      err ? reject(err) : resolve(result);
    };

    imap.once('ready', () => {
      imap.openBox(folder, readOnly, (err) => {
        if (err) return done(err);
        Promise.resolve(callback(imap))
          .then(r  => done(null, r))
          .catch(e => done(e));
      });
    });

    imap.once('error', done);
    imap.connect();
  });
}

// Construit les critères de recherche IMAP à partir des options
function buildCriteria(options = {}) {
  const criteria = [];

  switch (options.filter) {
    case 'unread':   criteria.push('UNSEEN'); break;
    case 'flagged':  criteria.push('FLAGGED'); break;
    default:         criteria.push('ALL');
  }

  if (options.sender)          criteria.push('FROM',    options.sender);
  if (options.subject_contains) criteria.push('SUBJECT', options.subject_contains);
  if (options.since) {
    // since: date ISO ou 'yesterday', 'last_week'
    let d;
    if (options.since === 'yesterday') {
      d = new Date(); d.setDate(d.getDate() - 1);
    } else if (options.since === 'last_week') {
      d = new Date(); d.setDate(d.getDate() - 7);
    } else {
      d = new Date(options.since);
    }
    if (!isNaN(d)) criteria.push('SINCE', d);
  }

  return criteria.length === 0 ? ['ALL'] : criteria;
}

// ── API publique ─────────────────────────────────────────────

/**
 * Liste les emails du dossier configuré.
 *
 * @param {object} options
 *   filter          : 'all' | 'unread' | 'flagged'         (défaut: 'all')
 *   sender          : filtrer par expéditeur (ex: "fournisseur@domaine.fr")
 *   subject_contains: filtrer sur le sujet
 *   since           : date ISO, 'yesterday', 'last_week'
 *   limit           : nombre max de résultats             (défaut: 10)
 * @returns {Promise<Array>} tableau d'objets email triés du plus récent au plus ancien
 */
async function listEmails(options = {}) {
  if (!isConfigured()) return { error: 'Boîte mail non configurée sur ce serveur.' };

  const limit    = Math.min(options.limit || 10, 50);
  const criteria = buildCriteria(options);

  return withInbox(true, (imap) => {
    return new Promise((resolve, reject) => {
      imap.search(criteria, (err, seqNums) => {
        if (err) return reject(err);
        if (!seqNums || seqNums.length === 0) return resolve([]);

        // Prendre les <limit> derniers messages (numéros de séquence les plus élevés)
        const selected = seqNums.slice(-limit);

        const promises = [];

        const f = imap.fetch(selected, {
          bodies:   'HEADER',
          struct:   true,
        });

        f.on('message', (msg) => {
          const chunks    = [];
          let   uid       = null;
          let   streamEnd = null;

          msg.on('attributes', (attrs) => { uid = attrs.uid; });

          msg.on('body', (stream) => {
            streamEnd = streamToBuffer(stream).then(buf => { chunks.push(buf); });
          });

          const p = new Promise((res) => {
            msg.once('end', async () => {
              try {
                if (streamEnd) await streamEnd;
                const buffer = Buffer.concat(chunks);
                const parsed = await simpleParser(buffer);
                res({
                  uid,
                  from:             parsed.from?.text   || 'Inconnu',
                  subject:          parsed.subject      || '(Sans objet)',
                  date:             parsed.date?.toISOString() || null,
                  has_attachments:  (parsed.attachments?.length || 0) > 0,
                  attachment_names: (parsed.attachments || [])
                    .map(a => a.filename)
                    .filter(Boolean),
                });
              } catch {
                res({ uid, error: 'Impossible de parser cet email' });
              }
            });
          });

          promises.push(p);
        });

        f.once('end', async () => {
          try {
            const emails = await Promise.all(promises);
            resolve(
              emails
                .filter(e => !e.error)
                .sort((a, b) => {
                  if (!a.date) return 1;
                  if (!b.date) return -1;
                  return new Date(b.date) - new Date(a.date);
                })
            );
          } catch (e) { reject(e); }
        });

        f.once('error', reject);
      });
    });
  });
}

/**
 * Lit un email complet par son UID.
 * Extrait le texte des pièces jointes PDF et texte brut.
 *
 * @param {number} uid
 * @param {boolean} markSeen  marquer l'email comme lu (défaut: false)
 * @returns {Promise<object>}
 */
async function readEmail(uid, markSeen = false) {
  if (!isConfigured()) return { error: 'Boîte mail non configurée sur ce serveur.' };

  return withInbox(!markSeen, (imap) => {
    return new Promise((resolve, reject) => {
      const f = imap.fetch([uid], {
        bodies:   '',      // corps entier (headers + body)
        struct:   true,
        markSeen,
      });

      const chunks = [];

      f.on('message', (msg) => {
        msg.on('body', (stream) => {
          stream.on('data', d => chunks.push(d));
        });

        msg.once('end', async () => {
          try {
            const buffer = Buffer.concat(chunks);
            const parsed = await simpleParser(buffer);

            // ── Extraction des pièces jointes ──────────────
            const attachments = [];
            for (const att of (parsed.attachments || [])) {
              const entry = {
                filename:    att.filename    || 'fichier_sans_nom',
                contentType: att.contentType || 'application/octet-stream',
                size:        att.size        || att.content?.length || 0,
                text:        null,
              };

              if (att.contentType === 'application/pdf' && att.content) {
                try {
                  const pdfData = await pdfParse(att.content);
                  // Tronquer à 15 000 chars pour ne pas saturer le contexte
                  entry.text  = pdfData.text.substring(0, 15000);
                  entry.pages = pdfData.numpages;
                } catch {
                  entry.text  = null;
                  entry.error = 'Impossible de lire ce PDF';
                }
              } else if (att.contentType?.startsWith('text/') && att.content) {
                entry.text = att.content.toString('utf-8').substring(0, 15000);
              }

              attachments.push(entry);
            }

            // ── Corps texte de l'email ─────────────────────
            const bodyText = (parsed.text || '')
              .replace(/\r\n/g, '\n')
              .substring(0, 5000);

            resolve({
              uid,
              from:        parsed.from?.text    || 'Inconnu',
              to:          parsed.to?.text       || '',
              subject:     parsed.subject        || '(Sans objet)',
              date:        parsed.date?.toISOString() || null,
              body:        bodyText,
              attachments,
            });
          } catch (err) { reject(err); }
        });
      });

      f.once('error', reject);
    });
  });
}

module.exports = { listEmails, readEmail, isConfigured };

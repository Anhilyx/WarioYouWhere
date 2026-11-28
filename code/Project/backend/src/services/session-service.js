import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { parse, serialize } from 'cookie';
export class SessionService {
  constructor(db, config) { this.db = db; this.config = config; }
  hash(token) { return createHash('sha256').update(token).digest('hex'); }
  tokenFrom(header = '') { try { return parse(header)[this.config.cookieName]; } catch { return null; } }
  async find(header) {
    const token = this.tokenFrom(header);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const session = await this.db('user_sessions').where({ token_hash: this.hash(token) }).where('expires_at', '>', Date.now()).first();
    if (!session) return null;
    const user = await this.db('users').where({ id: session.user_id }).first();
    return user ? { user, session, token } : null;
  }
  cookie(token) { return serialize(this.config.cookieName, token, { httpOnly: true, sameSite: 'lax', secure: this.config.cookieSecure, path: '/', maxAge: Math.floor(this.config.sessionDays * 86400) }); }
  async resolve(req, res, create = false) {
    let identity = await this.find(req.headers.cookie);
    const lifetime = this.config.sessionDays * 86400000;
    if (!identity && create) {
      const token = randomBytes(32).toString('hex'), now = Date.now();
      const user = { id: randomUUID(), nickname: `Traveler ${randomBytes(2).toString('hex')}`, mode: 'walk', available_at: null, created_at: now };
      const session = { token_hash: this.hash(token), user_id: user.id, expires_at: now + lifetime, created_at: now };
      await this.db.transaction(async trx => { await trx('users').insert(user); await trx('user_sessions').insert(session); });
      identity = { user, session, token };
      res.setHeader('Set-Cookie', this.cookie(token));
    } else if (identity && create) {
      if (identity.session.expires_at - Date.now() < lifetime * .8) await this.db('user_sessions').where({ token_hash: identity.session.token_hash }).update({ expires_at: Date.now() + lifetime });
      res.setHeader('Set-Cookie', this.cookie(identity.token));
    }
    return identity?.user || null;
  }
}

// Accessors for the Firebase identity that verifyFirebaseToken attaches to the
// request. firebase-admin's verifyIdToken() resolves to a decoded token whose
// subject is `uid`, but it also carries the legacy `user_id` claim, so both are
// accepted here rather than assuming how the middleware stores it.

export function getFirebaseUid(req) {
  const decoded = req.user ?? req.firebaseUser ?? null;
  return decoded?.uid ?? decoded?.user_id ?? req.firebaseUid ?? null;
}

export function getFirebaseEmail(req) {
  const decoded = req.user ?? req.firebaseUser ?? null;
  const email = decoded?.email;
  return typeof email === 'string' && email.length > 0 ? email : null;
}

export function isFirebaseEmailVerified(req) {
  const decoded = req.user ?? req.firebaseUser ?? null;
  return decoded?.email_verified === true || decoded?.emailVerified === true;
}

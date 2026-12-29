// This mapping is for TutorConnect synthetic fixture identities only.
export function fixtureLogin(email) {
  const name = email.split('@', 1)[0];
  const role = /admin/.test(name)
    ? 'admin'
    : ['triet', 'phuc', 'tutor', 'tu-vet'].includes(name)
      ? 'tutor'
      : 'student';
  return '/login/' + role;
}

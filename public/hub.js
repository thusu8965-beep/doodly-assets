// Keep existing room invitations and authentication callbacks working.
const callback = new URLSearchParams(location.hash.slice(1));
if (new URLSearchParams(location.search).has('room') ||
    ['access_token', 'error_code', 'error_description'].some(key => callback.has(key))) {
  location.replace('/ve.html' + location.search + location.hash);
}

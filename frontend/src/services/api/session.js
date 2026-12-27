/**
 * A new password ends every earlier session, this one included. The server
 * sends a fresh sign-in token so the person who changed it stays signed in.
 */
export const keepNewToken = (key) => ({ data }) => {
  if (data.token) localStorage.setItem(key, data.token);
  return data;
};

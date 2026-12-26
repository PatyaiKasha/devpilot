/**
 * The JSON body of an answer from another service. Reading stops as soon as
 * the body is larger than `maxBytes`, whatever its headers say.
 *
 * @param {Response} response
 * @param {number} maxBytes
 */
export async function readJson(response, maxBytes) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new Error('The answer is too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

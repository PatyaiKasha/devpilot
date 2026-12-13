/**
 * The authenticated actor (contract §11, architecture §10.3). Services receive
 * it as an argument and scope every record by `actor.id` (`owner_id`); they
 * never read identity from payload fields.
 *
 * @typedef {Readonly<{ id: string }>} Actor
 */

/** @returns {Actor} */
export function createActor(id) {
  return Object.freeze({ id });
}

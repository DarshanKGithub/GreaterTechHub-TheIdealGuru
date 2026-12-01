import { internshipOptions, type InternshipListing, type InternshipOption } from "@tig/contracts";
import { db, newId } from "../../db/database.js";
import { HttpError } from "../../http-error.js";

const missing = () => new HttpError(404, "INTERNSHIP_NOT_FOUND", "Internship listing not found.");

export async function internshipListings(admin = false, id?: string) {
  const listings = await db()<Omit<InternshipListing, "pricePaise">[]>`
    SELECT _id AS id, title, organization, description, eligibility, deadline, option, status, verified_at IS NOT NULL AS verified
    FROM internship_listings WHERE (${admin} OR (status = 'published' AND verified_at IS NOT NULL))
      AND (${id ?? null}::text IS NULL OR _id = ${id ?? null})
    ORDER BY deadline DESC, _id DESC LIMIT 100`;
  return listings.map((listing) => ({ ...listing, pricePaise: internshipOptions[listing.option].pricePaise }));
}

export async function internshipListing(id: string, admin = false) {
  const [listing] = await internshipListings(admin, id);
  if (!listing) throw missing();
  return listing;
}

export async function createInternshipListing(input: {
  title: string; organization: string; description: string; eligibility: string; deadline: string; option: InternshipOption;
}) {
  const id = newId();
  const [listing] = await db()`INSERT INTO internship_listings (_id, title, organization, description, eligibility, deadline, option)
    SELECT ${id}, ${input.title}, ${input.organization}, ${input.description}, ${input.eligibility}, ${input.deadline}::timestamptz, ${input.option}
    WHERE ${input.deadline}::timestamptz > clock_timestamp() RETURNING _id`;
  if (!listing) throw new HttpError(400, "INVALID_INTERNSHIP_DEADLINE", "Choose a future application deadline.");
  return internshipListing(id, true);
}

export async function verifyInternshipListing(id: string, userId: string) {
  const [listing] = await db()`UPDATE internship_listings SET verified_at = COALESCE(verified_at, now()),
    verified_by = COALESCE(verified_by, ${userId}) WHERE _id = ${id} RETURNING _id`;
  if (!listing) throw missing();
  return internshipListing(id, true);
}

export async function publishInternshipListing(id: string, status: "published" | "archived") {
  const [listing] = await db()`UPDATE internship_listings SET status = ${status} WHERE _id = ${id}
    AND (${status} = 'archived' OR (verified_at IS NOT NULL AND deadline > clock_timestamp())) RETURNING _id`;
  if (!listing) {
    await internshipListing(id, true);
    throw new HttpError(409, "INTERNSHIP_PUBLICATION_UNAVAILABLE", "Verify the listing and choose an open deadline before publishing.");
  }
  return internshipListing(id, true);
}

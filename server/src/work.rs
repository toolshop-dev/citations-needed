use rusqlite::{Connection, params};

use crate::db::now;
use crate::error::Result;

/// Inserts a work for this owner, or refreshes it when the OpenAlex ID is already stored. Returns the work id.
///
/// A different OpenAlex ID that reuses a DOI already held by this owner is an error, because the
/// DOI index is not part of the conflict target.
pub fn upsert_work(
    conn: &Connection,
    owner_id: i64,
    openalex_id: &str,
    doi: Option<&str>,
    title: &str,
) -> Result<i64> {
    let id = conn.query_row(
        "INSERT INTO work (owner_id, openalex_id, doi, title, fetched_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (owner_id, openalex_id) DO UPDATE SET
             doi = excluded.doi,
             title = excluded.title,
             fetched_at = excluded.fetched_at
         RETURNING id",
        params![owner_id, openalex_id, doi, title, now()],
        |r| r.get(0),
    )?;
    Ok(id)
}

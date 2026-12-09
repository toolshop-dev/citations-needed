use rusqlite::{Connection, params};

use crate::db::now;
use crate::error::{Error, Result};

pub fn create_run(
    conn: &Connection,
    owner_id: i64,
    claim_id: i64,
    queries: &[String],
) -> Result<i64> {
    let queries_json = serde_json::to_string(queries)?;
    let written = conn.execute(
        "INSERT INTO run (owner_id, claim_id, queries_json, created_at)
         SELECT ?1, c.id, ?3, ?4 FROM claim c
         WHERE c.id = ?2 AND c.owner_id = ?1",
        params![owner_id, claim_id, queries_json, now()],
    )?;
    if written == 0 {
        return Err(Error::NotFound);
    }
    Ok(conn.last_insert_rowid())
}

pub fn delete_run(conn: &Connection, owner_id: i64, run_id: i64) -> Result<()> {
    let deleted = conn.execute(
        "DELETE FROM run WHERE id = ?2 AND owner_id = ?1",
        params![owner_id, run_id],
    )?;
    if deleted == 0 {
        return Err(Error::NotFound);
    }
    Ok(())
}

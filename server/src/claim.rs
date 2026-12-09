use rusqlite::{Connection, params};

use crate::db::now;
use crate::error::{Error, Result};

pub fn create_claim(conn: &Connection, owner_id: i64, argument_id: i64, text: &str) -> Result<i64> {
    let written = conn.execute(
        "INSERT INTO claim (owner_id, argument_id, text, created_at)
         SELECT ?1, a.id, ?3, ?4 FROM argument a
         WHERE a.id = ?2 AND a.owner_id = ?1",
        params![owner_id, argument_id, text, now()],
    )?;
    if written == 0 {
        return Err(Error::NotFound);
    }
    Ok(conn.last_insert_rowid())
}

pub fn update_claim_text(
    conn: &Connection,
    owner_id: i64,
    claim_id: i64,
    text: &str,
) -> Result<()> {
    let written = conn.execute(
        "UPDATE claim SET text = ?3 WHERE id = ?2 AND owner_id = ?1",
        params![owner_id, claim_id, text],
    )?;
    require_one(written)
}

pub fn delete_claim(conn: &Connection, owner_id: i64, claim_id: i64) -> Result<()> {
    let deleted = conn.execute(
        "DELETE FROM claim WHERE id = ?2 AND owner_id = ?1",
        params![owner_id, claim_id],
    )?;
    require_one(deleted)
}

fn require_one(changed: usize) -> Result<()> {
    if changed == 0 {
        Err(Error::NotFound)
    } else {
        Ok(())
    }
}

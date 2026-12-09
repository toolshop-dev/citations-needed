use rusqlite::{Connection, OptionalExtension, params};

use crate::db::now;
use crate::error::{Error, Result};

#[derive(Debug, Clone, PartialEq)]
pub struct Bookmark {
    pub id: i64,
    pub owner_id: i64,
    pub run_id: Option<i64>,
    pub work_id: i64,
    pub snapshot: serde_json::Value,
    pub created_at: i64,
}

pub fn create_bookmark(
    conn: &Connection,
    owner_id: i64,
    run_id: i64,
    work_id: i64,
    snapshot: &serde_json::Value,
) -> Result<i64> {
    let snapshot_json = serde_json::to_string(snapshot)?;
    let written = conn.execute(
        "INSERT INTO bookmark (owner_id, run_id, work_id, snapshot_json, created_at)
         SELECT ?1, r.id, w.id, ?4, ?5 FROM run r
         JOIN work w ON w.owner_id = ?1 AND w.id = ?3
         WHERE r.id = ?2 AND r.owner_id = ?1",
        params![owner_id, run_id, work_id, snapshot_json, now()],
    )?;
    if written == 0 {
        return Err(Error::NotFound);
    }
    Ok(conn.last_insert_rowid())
}

pub fn list_bookmarks(conn: &Connection, owner_id: i64) -> Result<Vec<Bookmark>> {
    let mut stmt = conn.prepare(
        "SELECT id, owner_id, run_id, work_id, snapshot_json, created_at FROM bookmark
         WHERE owner_id = ?1 ORDER BY id",
    )?;
    let rows = stmt.query_map(params![owner_id], row_to_bookmark)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get_bookmark(conn: &Connection, owner_id: i64, id: i64) -> Result<Option<Bookmark>> {
    let found = conn
        .query_row(
            "SELECT id, owner_id, run_id, work_id, snapshot_json, created_at FROM bookmark
             WHERE owner_id = ?1 AND id = ?2",
            params![owner_id, id],
            row_to_bookmark,
        )
        .optional()?;
    Ok(found)
}

fn row_to_bookmark(r: &rusqlite::Row<'_>) -> rusqlite::Result<Bookmark> {
    let snapshot_text: String = r.get(4)?;
    let snapshot = serde_json::from_str(&snapshot_text).map_err(|e| {
        rusqlite::Error::FromSqlConversionFailure(4, rusqlite::types::Type::Text, Box::new(e))
    })?;
    Ok(Bookmark {
        id: r.get(0)?,
        owner_id: r.get(1)?,
        run_id: r.get(2)?,
        work_id: r.get(3)?,
        snapshot,
        created_at: r.get(5)?,
    })
}

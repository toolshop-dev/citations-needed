use rusqlite::{Connection, OptionalExtension, params};

use crate::db::now;
use crate::error::Result;

#[derive(Debug, Clone, PartialEq)]
pub struct Argument {
    pub id: i64,
    pub owner_id: i64,
    pub title: String,
    pub text: String,
    pub created_at: i64,
}

pub fn create_argument(conn: &Connection, owner_id: i64, title: &str, text: &str) -> Result<i64> {
    conn.execute(
        "INSERT INTO argument (owner_id, title, text, created_at) VALUES (?1, ?2, ?3, ?4)",
        params![owner_id, title, text, now()],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn list_arguments(conn: &Connection, owner_id: i64) -> Result<Vec<Argument>> {
    let mut stmt = conn.prepare(
        "SELECT id, owner_id, title, text, created_at FROM argument
         WHERE owner_id = ?1 ORDER BY id",
    )?;
    let rows = stmt.query_map(params![owner_id], row_to_argument)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get_argument(conn: &Connection, owner_id: i64, id: i64) -> Result<Option<Argument>> {
    let found = conn
        .query_row(
            "SELECT id, owner_id, title, text, created_at FROM argument
             WHERE owner_id = ?1 AND id = ?2",
            params![owner_id, id],
            row_to_argument,
        )
        .optional()?;
    Ok(found)
}

fn row_to_argument(r: &rusqlite::Row<'_>) -> rusqlite::Result<Argument> {
    Ok(Argument {
        id: r.get(0)?,
        owner_id: r.get(1)?,
        title: r.get(2)?,
        text: r.get(3)?,
        created_at: r.get(4)?,
    })
}

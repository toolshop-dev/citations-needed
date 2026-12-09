use argon2::password_hash::phc::PasswordHash;
use argon2::{Argon2, PasswordHasher, PasswordVerifier};
use base64::Engine;
use rusqlite::{Connection, OptionalExtension, params};

use crate::db::now;
use crate::error::{Error, Result};

/// Creates a user with an argon2 password hash and returns the user id.
pub fn create_user(conn: &Connection, username: &str, password: &str) -> Result<i64> {
    let hash = Argon2::default()
        .hash_password(password.as_bytes())
        .map_err(|e| Error::Hash(e.to_string()))?
        .to_string();
    conn.execute(
        "INSERT INTO users (username, password_hash, created_at) VALUES (?1, ?2, ?3)",
        params![username, hash, now()],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Parses an `Authorization: Basic ...` header and returns the user id when the credentials match.
/// Any malformed header, unknown user, wrong password or database error returns `None`.
pub fn basic_auth(conn: &Connection, header: &str) -> Option<i64> {
    let (scheme, encoded) = header.trim().split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("basic") {
        return None;
    }
    let decoded = base64::engine::general_purpose::STANDARD
        .decode(encoded.trim())
        .ok()?;
    let credentials = String::from_utf8(decoded).ok()?;
    let (username, password) = credentials.split_once(':')?;

    let (id, stored_hash): (i64, String) = conn
        .query_row(
            "SELECT id, password_hash FROM users WHERE username = ?1",
            params![username],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .ok()??;

    let parsed = PasswordHash::new(&stored_hash).ok()?;
    Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .ok()
        .map(|_| id)
}

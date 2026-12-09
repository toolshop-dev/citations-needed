use base64::Engine;
use citations_server::db::{migrate, open_in_memory};
use citations_server::users::{basic_auth, create_user};
use rusqlite::Connection;

fn fresh() -> Connection {
    let mut conn = open_in_memory().expect("open");
    migrate(&mut conn).expect("migrate");
    conn
}

fn basic(user: &str, pass: &str) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(format!("{user}:{pass}"));
    format!("Basic {encoded}")
}

#[test]
fn basic_auth_accepts_valid_and_rejects_invalid() {
    let conn = fresh();
    let alice = create_user(&conn, "alice", "correct horse").expect("create alice");
    let bob = create_user(&conn, "bob", "battery staple").expect("create bob");

    assert_eq!(
        basic_auth(&conn, &basic("alice", "correct horse")),
        Some(alice)
    );
    assert_eq!(
        basic_auth(&conn, &basic("bob", "battery staple")),
        Some(bob)
    );

    assert_eq!(
        basic_auth(&conn, &basic("alice", "wrong")),
        None,
        "wrong password"
    );
    assert_eq!(
        basic_auth(&conn, &basic("carol", "correct horse")),
        None,
        "unknown user"
    );
    assert_eq!(
        basic_auth(&conn, "Basic !!!not-base64!!!"),
        None,
        "malformed base64"
    );
    let no_colon = base64::engine::general_purpose::STANDARD.encode("alicecorrect horse");
    assert_eq!(
        basic_auth(&conn, &format!("Basic {no_colon}")),
        None,
        "no colon separator"
    );
    assert_eq!(
        basic_auth(&conn, "Bearer some-token"),
        None,
        "non-Basic scheme"
    );
    assert_eq!(basic_auth(&conn, ""), None, "empty header");
}

#[test]
fn passwords_are_not_stored_in_plain_text() {
    let conn = fresh();
    let id = create_user(&conn, "alice", "correct horse").expect("create");
    let stored: String = conn
        .query_row("SELECT password_hash FROM users WHERE id = ?1", [id], |r| {
            r.get(0)
        })
        .expect("read hash");
    assert_ne!(
        stored, "correct horse",
        "password must not be stored as plain text"
    );
    assert!(
        stored.starts_with("$argon2"),
        "expected a PHC argon2 string, got {stored}"
    );
}

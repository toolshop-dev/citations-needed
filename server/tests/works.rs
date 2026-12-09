use citations_server::db::{migrate, open_in_memory};
use citations_server::work::upsert_work;
use rusqlite::{Connection, params};

fn fresh() -> Connection {
    let mut conn = open_in_memory().expect("open");
    migrate(&mut conn).expect("migrate");
    conn
}

fn add_user(conn: &Connection, name: &str) -> i64 {
    conn.execute(
        "INSERT INTO users (username, password_hash, created_at) VALUES (?1, 'not-used', 0)",
        params![name],
    )
    .expect("insert user");
    conn.last_insert_rowid()
}

fn work_rows(conn: &Connection, owner: i64) -> i64 {
    conn.query_row(
        "SELECT COUNT(*) FROM work WHERE owner_id = ?1",
        params![owner],
        |r| r.get(0),
    )
    .expect("count")
}

#[test]
fn work_fetched_for_two_runs_is_stored_once() {
    let conn = fresh();
    let a = add_user(&conn, "alice");

    // Two runs fetch the same OpenAlex work.
    let first = upsert_work(&conn, a, "W100", Some("10.1000/abc"), "A study").expect("first fetch");
    let second =
        upsert_work(&conn, a, "W100", Some("10.1000/abc"), "A study").expect("second fetch");
    assert_eq!(
        first, second,
        "same OpenAlex ID must map to the same work row"
    );
    assert_eq!(work_rows(&conn, a), 1, "one work row for one OpenAlex ID");

    // A different OpenAlex ID that reuses the DOI for the same owner is rejected.
    assert!(
        upsert_work(&conn, a, "W200", Some("10.1000/abc"), "Another record").is_err(),
        "a second work with the same DOI for the same owner must be rejected"
    );
    assert_eq!(
        work_rows(&conn, a),
        1,
        "the rejected work must not be stored"
    );
}

#[test]
fn same_work_for_two_owners_is_stored_per_owner() {
    let conn = fresh();
    let a = add_user(&conn, "alice");
    let b = add_user(&conn, "bob");

    let wa = upsert_work(&conn, a, "W100", Some("10.1000/abc"), "A study").expect("alice");
    let wb = upsert_work(&conn, b, "W100", Some("10.1000/abc"), "A study").expect("bob");
    assert_ne!(wa, wb, "each owner gets their own work row");
    assert_eq!(work_rows(&conn, a), 1);
    assert_eq!(work_rows(&conn, b), 1);
}

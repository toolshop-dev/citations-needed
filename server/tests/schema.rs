use citations_server::db::{migrate, open_in_memory};
use rusqlite::Connection;

fn fresh() -> Connection {
    let mut conn = open_in_memory().expect("open");
    migrate(&mut conn).expect("migrate");
    conn
}

fn tables(conn: &Connection) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .expect("prepare");
    stmt.query_map([], |r| r.get::<_, String>(0))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect()
}

#[test]
fn migrations_apply_to_an_empty_database() {
    let conn = fresh();
    let names = tables(&conn);
    for table in [
        "users",
        "argument",
        "claim",
        "run",
        "work",
        "bookmark",
        "schema_migrations",
    ] {
        assert!(
            names.iter().any(|n| n == table),
            "missing table {table}; have {names:?}"
        );
    }
    let versions: Vec<i64> = conn
        .prepare("SELECT version FROM schema_migrations ORDER BY version")
        .expect("prepare")
        .query_map([], |r| r.get(0))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect();
    assert_eq!(versions, vec![1], "every migration version is recorded");
}

#[test]
fn migrations_are_idempotent() {
    let mut conn = fresh();
    let before: Vec<(i64, i64)> = conn
        .prepare("SELECT version, applied_at FROM schema_migrations ORDER BY version")
        .expect("prepare")
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect();
    let tables_before = tables(&conn);

    migrate(&mut conn).expect("second migrate must succeed");

    let after: Vec<(i64, i64)> = conn
        .prepare("SELECT version, applied_at FROM schema_migrations ORDER BY version")
        .expect("prepare")
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect();
    assert_eq!(
        before, after,
        "second run must not record or apply anything"
    );
    assert_eq!(tables_before, tables(&conn));
}

fn columns(conn: &Connection, table: &str) -> Vec<String> {
    conn.prepare(&format!("PRAGMA table_info({table})"))
        .expect("prepare")
        .query_map([], |r| r.get::<_, String>(1))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect()
}

#[test]
fn claim_table_has_no_run_reference() {
    let conn = fresh();
    let claim_cols = columns(&conn, "claim");
    assert!(
        claim_cols.iter().any(|c| c == "text"),
        "claim table not created; columns {claim_cols:?}"
    );
    assert!(
        !claim_cols.iter().any(|c| c == "run_id"),
        "claim must not have run_id; columns {claim_cols:?}"
    );

    let run_fks: Vec<(String, String)> = conn
        .prepare("PRAGMA foreign_key_list(run)")
        .expect("prepare")
        .query_map([], |r| Ok((r.get::<_, String>(2)?, r.get::<_, String>(3)?)))
        .expect("query")
        .map(|r| r.expect("row"))
        .collect();
    assert!(
        run_fks
            .iter()
            .any(|(table, from)| table == "claim" && from == "claim_id"),
        "run.claim_id must reference claim; foreign keys {run_fks:?}"
    );
}

#[test]
fn every_data_table_carries_an_owner() {
    let conn = fresh();
    for table in ["argument", "claim", "run", "work", "bookmark"] {
        assert!(
            columns(&conn, table).iter().any(|c| c == "owner_id"),
            "{table} has no owner_id column"
        );
    }
}

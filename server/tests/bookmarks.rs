use citations_server::argument::create_argument;
use citations_server::bookmark::{create_bookmark, get_bookmark};
use citations_server::claim::{create_claim, delete_claim, update_claim_text};
use citations_server::db::{migrate, open_in_memory};
use citations_server::run::{create_run, delete_run};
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

#[test]
fn bookmark_keeps_original_text_after_argument_restructure() {
    let conn = fresh();
    let a = add_user(&conn, "alice");

    let arg = create_argument(&conn, a, "Coffee", "Coffee is healthy.").expect("argument");
    let claim = create_claim(&conn, a, arg, "Coffee is healthy.").expect("claim");
    let queries = vec![
        "coffee health outcomes".to_string(),
        "caffeine cohort".to_string(),
    ];
    let run = create_run(&conn, a, claim, &queries).expect("run");
    let work = upsert_work(&conn, a, "W1", Some("10.1000/x"), "A cohort study").expect("work");

    let snapshot = serde_json::json!({
        "claim": "Coffee is healthy.",
        "queries": queries,
    });
    let bookmark = create_bookmark(&conn, a, run, work, &snapshot).expect("bookmark");

    // Edit, then delete the run and the claim.
    update_claim_text(&conn, a, claim, "Coffee is harmful.").expect("edit claim");
    delete_run(&conn, a, run).expect("delete run");
    delete_claim(&conn, a, claim).expect("delete claim");

    let kept = get_bookmark(&conn, a, bookmark)
        .expect("get bookmark")
        .expect("bookmark must survive the restructure");
    assert_eq!(
        kept.run_id, None,
        "run link is cleared, the bookmark row stays"
    );
    assert_eq!(
        kept.snapshot["claim"], "Coffee is healthy.",
        "original claim text kept"
    );
    assert_eq!(
        kept.snapshot["queries"],
        serde_json::json!(queries),
        "original queries kept"
    );
}

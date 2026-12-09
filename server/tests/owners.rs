use citations_server::argument::{create_argument, get_argument, list_arguments};
use citations_server::bookmark::{create_bookmark, get_bookmark, list_bookmarks};
use citations_server::claim::create_claim;
use citations_server::db::{migrate, open_in_memory};
use citations_server::run::create_run;
use citations_server::work::upsert_work;
use rusqlite::{Connection, params};

fn fresh() -> Connection {
    let mut conn = open_in_memory().expect("open");
    migrate(&mut conn).expect("migrate");
    conn
}

/// Inserts a user row directly so these tests exercise only the data layer.
fn add_user(conn: &Connection, name: &str) -> i64 {
    conn.execute(
        "INSERT INTO users (username, password_hash, created_at) VALUES (?1, 'not-used', 0)",
        params![name],
    )
    .expect("insert user");
    conn.last_insert_rowid()
}

#[test]
fn user_sees_only_own_arguments() {
    let conn = fresh();
    let a = add_user(&conn, "alice");
    let b = add_user(&conn, "bob");

    let id = create_argument(&conn, a, "Coffee", "Coffee is healthy.").expect("create");

    let a_list = list_arguments(&conn, a).expect("list a");
    assert_eq!(a_list.len(), 1, "alice must see her argument");
    assert_eq!(a_list[0].id, id);

    let b_list = list_arguments(&conn, b).expect("list b");
    assert!(
        b_list.is_empty(),
        "bob must not see alice's argument, got {b_list:?}"
    );

    let b_get = get_argument(&conn, b, id).expect("get as b");
    assert!(b_get.is_none(), "bob must not fetch alice's argument by id");
}

#[test]
fn user_sees_only_own_bookmarks() {
    let conn = fresh();
    let a = add_user(&conn, "alice");
    let b = add_user(&conn, "bob");

    let arg = create_argument(&conn, a, "Coffee", "Coffee is healthy.").expect("argument");
    let claim = create_claim(&conn, a, arg, "Coffee is healthy.").expect("claim");
    let run = create_run(&conn, a, claim, &["coffee health".to_string()]).expect("run");
    let work = upsert_work(&conn, a, "W1", Some("10.1/x"), "A study").expect("work");
    let snapshot = serde_json::json!({"claim": "Coffee is healthy.", "queries": ["coffee health"]});
    let id = create_bookmark(&conn, a, run, work, &snapshot).expect("bookmark");

    let a_list = list_bookmarks(&conn, a).expect("list a");
    assert_eq!(a_list.len(), 1, "alice must see her bookmark");
    assert_eq!(a_list[0].id, id);

    assert!(
        list_bookmarks(&conn, b).expect("list b").is_empty(),
        "bob must not list alice's bookmarks"
    );
    assert!(
        get_bookmark(&conn, b, id).expect("get as b").is_none(),
        "bob must not fetch alice's bookmark"
    );
}

#[test]
fn cannot_link_to_another_owners_rows() {
    let conn = fresh();
    let a = add_user(&conn, "alice");
    let b = add_user(&conn, "bob");

    let arg_a = create_argument(&conn, a, "Coffee", "Coffee is healthy.").expect("argument");
    let claim_a = create_claim(&conn, a, arg_a, "Coffee is healthy.").expect("claim");
    let run_a = create_run(&conn, a, claim_a, &["coffee".to_string()]).expect("run");
    let work_a = upsert_work(&conn, a, "W1", None, "A study").expect("work");
    let snap = serde_json::json!({"claim": "x"});

    assert!(
        create_claim(&conn, b, arg_a, "bob's claim").is_err(),
        "bob must not create a claim on alice's argument"
    );
    assert!(
        create_run(&conn, b, claim_a, &["q".to_string()]).is_err(),
        "bob must not create a run on alice's claim"
    );
    assert!(
        create_bookmark(&conn, b, run_a, work_a, &snap).is_err(),
        "bob must not bookmark alice's run and work"
    );
    let bob_work = upsert_work(&conn, b, "W2", None, "Bob's study").expect("bob's own work");
    assert!(
        create_bookmark(&conn, b, run_a, bob_work, &snap).is_err(),
        "bob must not bookmark alice's run with his own work"
    );
}

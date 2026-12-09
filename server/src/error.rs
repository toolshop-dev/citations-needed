use std::fmt;

/// Errors from the data layer.
#[derive(Debug)]
pub enum Error {
    /// A SQLite error.
    Sql(rusqlite::Error),
    /// A row was not found, or it belongs to another owner, so nothing was written.
    NotFound,
    /// Password hashing failed.
    Hash(String),
    /// A JSON value could not be encoded.
    Json(serde_json::Error),
}

pub type Result<T> = std::result::Result<T, Error>;

impl From<rusqlite::Error> for Error {
    fn from(err: rusqlite::Error) -> Self {
        Error::Sql(err)
    }
}

impl From<serde_json::Error> for Error {
    fn from(err: serde_json::Error) -> Self {
        Error::Json(err)
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Sql(err) => write!(f, "sql error: {err}"),
            Error::NotFound => write!(f, "row not found for this owner"),
            Error::Hash(msg) => write!(f, "hash error: {msg}"),
            Error::Json(err) => write!(f, "json error: {err}"),
        }
    }
}

impl std::error::Error for Error {}

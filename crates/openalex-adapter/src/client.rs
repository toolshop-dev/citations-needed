use serde_json::Value;
use std::fmt;
use std::future::Future;

#[derive(Debug, Clone, PartialEq)]
pub enum OpenAlexError {
    Transport(String),
    Status(u16),
    Parse(String),
}

impl fmt::Display for OpenAlexError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            OpenAlexError::Transport(message) => write!(f, "transport error: {message}"),
            OpenAlexError::Status(code) => write!(f, "OpenAlex returned HTTP {code}"),
            OpenAlexError::Parse(message) => write!(f, "could not parse response: {message}"),
        }
    }
}

impl std::error::Error for OpenAlexError {}

/// HTTP layer seam. Production uses `ReqwestClient`; tests use a fake.
pub trait JsonGet {
    fn get_json(
        &self,
        url: &str,
        query: &[(String, String)],
    ) -> impl Future<Output = Result<Value, OpenAlexError>> + Send;
}

pub struct ReqwestClient {
    http: reqwest::Client,
}

impl ReqwestClient {
    pub fn new() -> Result<Self, OpenAlexError> {
        let http = reqwest::Client::builder()
            .user_agent("openalex-adapter")
            .build()
            .map_err(|error| OpenAlexError::Transport(error.without_url().to_string()))?;
        Ok(Self { http })
    }
}

impl JsonGet for ReqwestClient {
    async fn get_json(
        &self,
        url: &str,
        query: &[(String, String)],
    ) -> Result<Value, OpenAlexError> {
        let response = self
            .http
            .get(url)
            .query(query)
            .send()
            .await
            .map_err(|error| OpenAlexError::Transport(error.without_url().to_string()))?;
        let status = response.status();
        if !status.is_success() {
            return Err(OpenAlexError::Status(status.as_u16()));
        }
        response
            .json::<Value>()
            .await
            .map_err(|error| OpenAlexError::Parse(error.without_url().to_string()))
    }
}

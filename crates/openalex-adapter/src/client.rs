use serde_json::Value;
use std::fmt;
use std::future::Future;
use std::time::Duration;

/// Applied to both connect and whole-request time, so a stalled OpenAlex connection cannot hang a run.
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(15);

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
        Self::with_timeout(DEFAULT_TIMEOUT)
    }

    pub fn with_timeout(timeout: Duration) -> Result<Self, OpenAlexError> {
        let http = reqwest::Client::builder()
            .user_agent("openalex-adapter")
            .connect_timeout(timeout)
            .timeout(timeout)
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::thread;
    use std::time::Instant;

    /// Accepts connections and never answers. Each connection is dropped after 10 seconds
    /// so a missing timeout fails the test instead of hanging it.
    fn stalled_server() -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(10));
                    drop(stream);
                });
            }
        });
        format!("http://{address}/works")
    }

    #[tokio::test]
    async fn stalled_connection_fails_within_configured_timeout() {
        let client = ReqwestClient::with_timeout(Duration::from_millis(300)).unwrap();
        let url = stalled_server();
        let started = Instant::now();
        let result = client.get_json(&url, &[]).await;
        let elapsed = started.elapsed();
        assert!(
            matches!(result, Err(OpenAlexError::Transport(_))),
            "expected a transport error, got {result:?}"
        );
        assert!(
            elapsed < Duration::from_secs(3),
            "request took {elapsed:?}, the 300ms timeout was not applied"
        );
    }
}

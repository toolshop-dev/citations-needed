use crate::client::{JsonGet, OpenAlexError};
use crate::config::Config;
use crate::work::{self, Work};

pub const PER_PAGE: u32 = 25;
pub const SELECT_FIELDS: &str = "id,doi,title,display_name,publication_year,authorships,primary_location,cited_by_count,open_access,abstract_inverted_index";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Recency {
    Recent,
    Foundational,
    Either,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Claim {
    pub text: String,
    pub sub_claims: Vec<String>,
    pub recency: Recency,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stage {
    Keyword,
    Semantic,
    ClaimSemantic,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SearchError {
    pub stage: Stage,
    pub query: String,
    pub error: OpenAlexError,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct ReadingResult {
    pub works: Vec<Work>,
    pub errors: Vec<SearchError>,
}

pub fn current_year() -> i32 {
    time::OffsetDateTime::now_utc().year()
}

/// Builds the query string shared by keyword and semantic searches.
fn request_query(
    config: &Config,
    search_key: &str,
    query: &str,
    from_year: Option<i32>,
) -> Vec<(String, String)> {
    let mut params = vec![
        (search_key.to_string(), query.to_string()),
        ("per_page".to_string(), PER_PAGE.to_string()),
        ("select".to_string(), SELECT_FIELDS.to_string()),
    ];
    if let Some(year) = from_year {
        params.push((
            "filter".to_string(),
            format!("from_publication_date:{year}-01-01"),
        ));
    }
    if let Some(mailto) = &config.mailto {
        params.push(("mailto".to_string(), mailto.clone()));
    }
    if let Some(key) = &config.api_key {
        params.push(("api_key".to_string(), key.clone()));
    }
    params
}

async fn search_works<C: JsonGet>(
    client: &C,
    config: &Config,
    search_key: &str,
    query: &str,
    from_year: Option<i32>,
) -> Result<Vec<Work>, OpenAlexError> {
    let url = format!("{}/works", config.base_url.trim_end_matches('/'));
    let params = request_query(config, search_key, query, from_year);
    let body = client.get_json(&url, &params).await?;
    let items = body["results"]
        .as_array()
        .ok_or_else(|| OpenAlexError::Parse("response has no results array".to_string()))?;
    Ok(items.iter().filter_map(work::parse_work).collect())
}

pub async fn keyword_search<C: JsonGet>(
    client: &C,
    config: &Config,
    query: &str,
    from_year: Option<i32>,
) -> Result<Vec<Work>, OpenAlexError> {
    search_works(client, config, "search", query, from_year).await
}

pub async fn semantic_search<C: JsonGet>(
    client: &C,
    config: &Config,
    query: &str,
    from_year: Option<i32>,
) -> Result<Vec<Work>, OpenAlexError> {
    search_works(client, config, "search.semantic", query, from_year).await
}

/// Runs keyword search, falls back to semantic search when keyword finds fewer than two
/// records, then runs one semantic search over the claim plus its sub-claims.
/// Errors are collected rather than returned, so one failing search does not end the run.
pub async fn find_reading<C: JsonGet>(
    client: &C,
    config: &Config,
    claim: &Claim,
    current_year: i32,
) -> ReadingResult {
    let from_year = match claim.recency {
        Recency::Recent => Some(current_year - 5),
        Recency::Foundational | Recency::Either => None,
    };
    let mut works = Vec::new();
    let mut errors = Vec::new();

    let keyword_count = match keyword_search(client, config, &claim.text, from_year).await {
        Ok(found) => {
            let count = found.len();
            works.extend(found);
            count
        }
        Err(error) => {
            errors.push(SearchError {
                stage: Stage::Keyword,
                query: claim.text.clone(),
                error,
            });
            0
        }
    };

    if keyword_count < 2 {
        match semantic_search(client, config, &claim.text, from_year).await {
            Ok(found) => works.extend(found),
            Err(error) => errors.push(SearchError {
                stage: Stage::Semantic,
                query: claim.text.clone(),
                error,
            }),
        }
    }

    let claim_query = std::iter::once(claim.text.as_str())
        .chain(claim.sub_claims.iter().map(String::as_str))
        .collect::<Vec<_>>()
        .join(" ");
    match semantic_search(client, config, &claim_query, from_year).await {
        Ok(found) => works.extend(found),
        Err(error) => errors.push(SearchError {
            stage: Stage::ClaimSemantic,
            query: claim_query,
            error,
        }),
    }

    ReadingResult {
        works: work::dedupe(works),
        errors,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};
    use std::future::Future;
    use std::sync::Mutex;

    type Query = Vec<(String, String)>;
    type Responder = Box<dyn Fn(&Query) -> Result<Value, OpenAlexError> + Send + Sync>;

    /// Records every request and answers from a closure. Never touches the network.
    struct FakeClient {
        calls: Mutex<Vec<Query>>,
        respond: Responder,
    }

    impl FakeClient {
        fn new(
            respond: impl Fn(&Query) -> Result<Value, OpenAlexError> + Send + Sync + 'static,
        ) -> Self {
            Self {
                calls: Mutex::new(Vec::new()),
                respond: Box::new(respond),
            }
        }

        fn calls(&self) -> Vec<Query> {
            self.calls.lock().unwrap().clone()
        }
    }

    impl JsonGet for FakeClient {
        fn get_json(
            &self,
            _url: &str,
            query: &[(String, String)],
        ) -> impl Future<Output = Result<Value, OpenAlexError>> + Send {
            let query = query.to_vec();
            self.calls.lock().unwrap().push(query.clone());
            let answer = (self.respond)(&query);
            async move { answer }
        }
    }

    fn param<'a>(query: &'a Query, key: &str) -> Option<&'a str> {
        query
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value.as_str())
    }

    fn texts_for(calls: &[Query], key: &str) -> Vec<String> {
        calls
            .iter()
            .filter_map(|call| param(call, key).map(str::to_string))
            .collect()
    }

    fn results(titles: &[&str]) -> Result<Value, OpenAlexError> {
        let items: Vec<Value> = titles
            .iter()
            .map(|title| json!({ "title": title, "publication_year": 2020 }))
            .collect();
        Ok(json!({ "results": items }))
    }

    fn config() -> Config {
        Config::from_lookup(|key| match key {
            "OPENALEX_MAILTO" => Some("pool@example.test".to_string()),
            "OPENALEX_API_KEY" => Some("test-key".to_string()),
            _ => None,
        })
    }

    fn no_config() -> Config {
        Config::from_lookup(|_| None)
    }

    fn claim(text: &str, subs: &[&str], recency: Recency) -> Claim {
        Claim {
            text: text.to_string(),
            sub_claims: subs.iter().map(|s| s.to_string()).collect(),
            recency,
        }
    }

    #[tokio::test]
    async fn keyword_then_semantic_fallback_under_two() {
        let client = FakeClient::new(|query| match param(query, "search") {
            Some(_) => results(&["Only one"]),
            None => results(&["Semantic A", "Semantic B"]),
        });
        let found = find_reading(
            &client,
            &config(),
            &claim(
                "solar panels efficiency",
                &["panel degradation"],
                Recency::Either,
            ),
            2026,
        )
        .await;
        let calls = client.calls();
        assert!(
            texts_for(&calls, "search.semantic").contains(&"solar panels efficiency".to_string())
        );
        assert_eq!(found.works.len(), 3);
        assert!(found.errors.is_empty());
    }

    #[tokio::test]
    async fn no_semantic_call_when_keyword_has_two_or_more() {
        let client = FakeClient::new(|query| match param(query, "search") {
            Some(_) => results(&["First", "Second"]),
            None => results(&[]),
        });
        find_reading(
            &client,
            &config(),
            &claim(
                "solar panels efficiency",
                &["panel degradation"],
                Recency::Either,
            ),
            2026,
        )
        .await;
        let semantic = texts_for(&client.calls(), "search.semantic");
        assert!(!semantic.contains(&"solar panels efficiency".to_string()));
    }

    #[tokio::test]
    async fn claim_semantic_search_uses_claim_and_subclaims() {
        let client = FakeClient::new(|query| match param(query, "search") {
            Some(_) => results(&["First", "Second"]),
            None => results(&[]),
        });
        find_reading(
            &client,
            &config(),
            &claim("A", &["B", "C"], Recency::Either),
            2026,
        )
        .await;
        assert_eq!(texts_for(&client.calls(), "search.semantic"), vec!["A B C"]);
    }

    #[tokio::test]
    async fn recent_sets_from_year_to_current_minus_five() {
        let client = FakeClient::new(|_| results(&[]));
        find_reading(
            &client,
            &config(),
            &claim("A", &["B"], Recency::Recent),
            2026,
        )
        .await;
        let calls = client.calls();
        assert_eq!(calls.len(), 3, "keyword, fallback and claim searches");
        for call in &calls {
            assert_eq!(
                param(call, "filter"),
                Some("from_publication_date:2021-01-01")
            );
        }

        for recency in [Recency::Foundational, Recency::Either] {
            let client = FakeClient::new(|_| results(&[]));
            find_reading(&client, &config(), &claim("A", &["B"], recency), 2026).await;
            for call in &client.calls() {
                assert_eq!(
                    param(call, "filter"),
                    None,
                    "{recency:?} must not filter by year"
                );
            }
        }
    }

    #[tokio::test]
    async fn search_requests_use_page_size_and_select_fields() {
        let client = FakeClient::new(|_| results(&[]));
        find_reading(&client, &config(), &claim("A", &[], Recency::Either), 2026).await;
        for call in &client.calls() {
            assert_eq!(param(call, "per_page"), Some("25"));
            assert_eq!(param(call, "select"), Some(SELECT_FIELDS));
        }
    }

    #[tokio::test]
    async fn one_failing_search_does_not_break_run() {
        let client = FakeClient::new(|query| {
            match (param(query, "search"), param(query, "search.semantic")) {
                (Some(_), _) => results(&["Keyword paper"]),
                (None, Some("A B")) => {
                    Err(OpenAlexError::Transport("connection reset".to_string()))
                }
                (None, Some(_)) => results(&["Semantic paper"]),
                _ => results(&[]),
            }
        });
        let found = find_reading(
            &client,
            &config(),
            &claim("A", &["B"], Recency::Either),
            2026,
        )
        .await;
        let titles: Vec<&str> = found.works.iter().map(|w| w.title.as_str()).collect();
        assert!(titles.contains(&"Keyword paper"));
        assert!(titles.contains(&"Semantic paper"));
        assert_eq!(found.errors.len(), 1);
        assert_eq!(found.errors[0].stage, Stage::ClaimSemantic);
        assert_eq!(found.errors[0].query, "A B");
    }

    #[tokio::test]
    async fn failed_keyword_counts_as_zero_and_fallback_runs() {
        let client = FakeClient::new(|query| match param(query, "search") {
            Some(_) => Err(OpenAlexError::Status(503)),
            None => results(&["Semantic one", "Semantic two"]),
        });
        let found = find_reading(&client, &config(), &claim("A", &[], Recency::Either), 2026).await;
        assert_eq!(found.works.len(), 2);
        assert_eq!(found.errors.len(), 1);
        assert_eq!(found.errors[0].stage, Stage::Keyword);
        assert_eq!(found.errors[0].query, "A");
    }

    #[tokio::test]
    async fn failed_keyword_is_not_counted_as_two_records() {
        let client = FakeClient::new(|query| match param(query, "search") {
            Some(_) => Err(OpenAlexError::Transport("timed out".to_string())),
            None => results(&["Semantic one"]),
        });
        let found = find_reading(
            &client,
            &config(),
            &claim("A", &["B"], Recency::Either),
            2026,
        )
        .await;
        assert_eq!(
            texts_for(&client.calls(), "search.semantic"),
            vec!["A", "A B"],
            "a failed keyword search must still trigger one fallback semantic search"
        );
        assert_eq!(found.errors.len(), 1);
        assert_eq!(found.errors[0].stage, Stage::Keyword);
        assert_eq!(found.errors[0].query, "A");
    }

    #[tokio::test]
    async fn polite_pool_and_api_key_from_config() {
        let client = FakeClient::new(|_| results(&[]));
        find_reading(
            &client,
            &config(),
            &claim("A", &["B"], Recency::Either),
            2026,
        )
        .await;
        for call in &client.calls() {
            assert_eq!(param(call, "mailto"), Some("pool@example.test"));
            assert_eq!(param(call, "api_key"), Some("test-key"));
        }

        let client = FakeClient::new(|_| results(&[]));
        find_reading(
            &client,
            &no_config(),
            &claim("A", &["B"], Recency::Either),
            2026,
        )
        .await;
        for call in &client.calls() {
            assert_eq!(param(call, "mailto"), None);
            assert_eq!(param(call, "api_key"), None);
        }
    }
}

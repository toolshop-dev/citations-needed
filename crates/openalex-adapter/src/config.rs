pub const DEFAULT_BASE_URL: &str = "https://api.openalex.org";

#[derive(Debug, Clone, PartialEq)]
pub struct Config {
    /// Polite-pool contact address, sent as `mailto`. Read only from OPENALEX_MAILTO.
    pub mailto: Option<String>,
    /// Optional API key, sent as `api_key`. Read only from OPENALEX_API_KEY.
    pub api_key: Option<String>,
    pub base_url: String,
}

impl Config {
    /// Builds the config from an injected lookup, so tests never touch the process environment.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Self {
        let present = |key: &str| {
            lookup(key)
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        Self {
            mailto: present("OPENALEX_MAILTO"),
            api_key: present("OPENALEX_API_KEY"),
            base_url: DEFAULT_BASE_URL.to_string(),
        }
    }

    /// Builds the config from the process environment at runtime.
    pub fn from_env() -> Self {
        Self::from_lookup(|key| std::env::var(key).ok())
    }
}

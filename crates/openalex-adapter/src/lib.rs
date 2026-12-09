pub mod client;
pub mod config;
pub mod search;
pub mod work;

pub use client::{JsonGet, OpenAlexError, ReqwestClient};
pub use config::Config;
pub use search::{
    current_year, find_reading, keyword_search, semantic_search, Claim, ReadingResult, Recency,
    SearchError, Stage,
};
pub use work::Work;

use serde_json::Value;
use std::collections::HashSet;

pub const ABSTRACT_CHAR_LIMIT: usize = 600;

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Work {
    pub title: String,
    pub authors: Vec<String>,
    pub year: Option<i32>,
    pub venue: Option<String>,
    pub citations: u64,
    pub doi: Option<String>,
    pub openalex_id: String,
    pub is_oa: bool,
    pub abstract_text: Option<String>,
}

fn non_empty(text: &str) -> Option<String> {
    let trimmed = text.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_string())
}

/// Maps one OpenAlex work object to a `Work`. Returns `None` when there is no title.
pub fn parse_work(value: &Value) -> Option<Work> {
    let title = value
        .get("title")
        .and_then(Value::as_str)
        .and_then(non_empty)
        .or_else(|| {
            value
                .get("display_name")
                .and_then(Value::as_str)
                .and_then(non_empty)
        })?;

    let authors = value["authorships"]
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|item| item["author"]["display_name"].as_str())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();

    let doi = value["doi"]
        .as_str()
        .map(|raw| {
            raw.strip_prefix("https://doi.org/")
                .or_else(|| raw.strip_prefix("http://doi.org/"))
                .unwrap_or(raw)
                .to_string()
        })
        .and_then(|doi| non_empty(&doi));

    let openalex_id = value["id"]
        .as_str()
        .map(|id| {
            id.strip_prefix("https://openalex.org/")
                .unwrap_or(id)
                .to_string()
        })
        .unwrap_or_default();

    Some(Work {
        title,
        authors,
        year: value["publication_year"]
            .as_i64()
            .and_then(|year| i32::try_from(year).ok()),
        venue: value["primary_location"]["source"]["display_name"]
            .as_str()
            .and_then(non_empty),
        citations: value["cited_by_count"].as_u64().unwrap_or(0),
        doi,
        openalex_id,
        is_oa: value["open_access"]["is_oa"].as_bool().unwrap_or(false),
        abstract_text: rebuild_abstract(&value["abstract_inverted_index"])
            .map(|text| truncate_chars(&text, ABSTRACT_CHAR_LIMIT)),
    })
}

/// Rebuilds plain text from an OpenAlex `abstract_inverted_index` (word -> positions).
pub fn rebuild_abstract(index: &Value) -> Option<String> {
    let mut placed: Vec<(u64, &str)> = Vec::new();
    for (word, positions) in index.as_object()? {
        for position in positions.as_array()?.iter().filter_map(Value::as_u64) {
            placed.push((position, word.as_str()));
        }
    }
    if placed.is_empty() {
        return None;
    }
    placed.sort_by_key(|(position, _)| *position);
    let words: Vec<&str> = placed.into_iter().map(|(_, word)| word).collect();
    Some(words.join(" "))
}

/// Keeps the first `limit` Unicode scalar values of `text`.
pub fn truncate_chars(text: &str, limit: usize) -> String {
    text.chars().take(limit).collect()
}

/// Lowercases, turns punctuation into spaces and collapses whitespace.
pub fn normalise_title(title: &str) -> String {
    title
        .chars()
        .map(|c| {
            if c.is_alphanumeric() {
                c.to_lowercase().collect::<String>()
            } else {
                " ".to_string()
            }
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Keeps the first work for each (normalised title, year) pair.
pub fn dedupe(works: Vec<Work>) -> Vec<Work> {
    let mut seen = HashSet::new();
    works
        .into_iter()
        .filter(|work| seen.insert((normalise_title(&work.title), work.year)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn fixture() -> Value {
        serde_json::from_str(include_str!("../tests/fixtures/work_full.json")).unwrap()
    }

    fn titled(title: &str, year: i32) -> Work {
        Work {
            title: title.to_string(),
            year: Some(year),
            ..Work::default()
        }
    }

    #[test]
    fn parses_work_fields() {
        let work = parse_work(&fixture()).expect("fixture has a title");
        assert_eq!(work.title, "Example Study of Sample Things");
        assert_eq!(work.authors, vec!["Ada Lovelace", "Alan Turing"]);
        assert_eq!(work.year, Some(2019));
        assert_eq!(work.venue.as_deref(), Some("Journal of Examples"));
        assert_eq!(work.citations, 412);
        assert_eq!(work.doi.as_deref(), Some("10.1000/example.2019.001"));
        assert_eq!(work.openalex_id, "W2741809807");
        assert!(work.is_oa);
        assert_eq!(work.abstract_text.as_deref(), Some("This Sample is works."));
    }

    #[test]
    fn missing_optional_fields_become_none_or_default() {
        let value = json!({
            "id": "https://openalex.org/W1",
            "title": "Only a title",
            "doi": null,
            "primary_location": null,
            "authorships": [],
            "abstract_inverted_index": null
        });
        let work = parse_work(&value).expect("title is present");
        assert_eq!(work.doi, None);
        assert_eq!(work.venue, None);
        assert_eq!(work.abstract_text, None);
        assert_eq!(work.year, None);
        assert!(!work.is_oa);
        assert_eq!(work.citations, 0);
        assert!(work.authors.is_empty());
    }

    #[test]
    fn abstract_rebuilt_in_word_order() {
        let index = json!({ "the": [0, 3], "cat": [1], "sat": [2], "mat.": [4] });
        assert_eq!(
            rebuild_abstract(&index).as_deref(),
            Some("the cat sat the mat.")
        );
    }

    #[test]
    fn abstract_truncated_to_600_chars() {
        let long_ascii = json!({ "a".repeat(1000): [0] });
        let ascii = parse_work(&json!({ "title": "t", "abstract_inverted_index": long_ascii }))
            .unwrap()
            .abstract_text
            .unwrap();
        assert_eq!(ascii.chars().count(), 600);

        let multibyte = json!({ "é".repeat(1000): [0] });
        let text = parse_work(&json!({ "title": "t", "abstract_inverted_index": multibyte }))
            .unwrap()
            .abstract_text
            .unwrap();
        assert_eq!(text, "é".repeat(600));
        assert_eq!(truncate_chars("héllo", 2), "hé");
    }

    #[test]
    fn dedupes_by_normalised_title_and_year() {
        let kept = dedupe(vec![
            titled("The  Cat, sat!", 2020),
            titled("the cat sat", 2020),
            titled("the cat sat", 2021),
        ]);
        assert_eq!(kept.len(), 2);
        assert_eq!(kept[0].title, "The  Cat, sat!");
        assert_eq!(kept[0].year, Some(2020));
        assert_eq!(kept[1].year, Some(2021));
        assert_eq!(normalise_title("The  Cat, sat!"), "the cat sat");
    }
}

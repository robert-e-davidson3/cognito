# Development Context for Cognito

## Vision
Create an intelligent document analysis system that understands relationships between documents and can efficiently analyze them using a combination of LLM and traditional approaches.

## Core Goals

### Smart Document Context Selection
* Primary context specification
  * Allow specifying primary document(s) for each query
  * Weight relevance of other documents based on relationship to primary ones
  * Consider semantic relevance to the query itself

### Document Relationship Mapping
* Automatic relationship detection
  * Entity extraction (names, dates, organizations)
  * Directory/path-based grouping
  * Semantic similarity via embeddings (could be cheaper than full LLM analysis)
  * Content type relationships (e.g., code that implements spec in doc)
* Manual relationship definition
  * User-defined relationships with optional context
  * Relationship strength/confidence scoring
  * Support for different types of relationships (implements, references, depends on, etc.)
* Hybrid approach
  * Use cheap methods first (path-based, entity matching)
  * Fall back to more expensive methods when needed
  * Allow manual override/correction of automatic relationships
  * Periodically analyze groups of summaries to detect patterns

### Embeddings Strategy
* Purpose and benefits
  * Fast O(n) relationship detection vs O(n²) pairwise comparison
  * Cached reuse for efficiency
  * Support for multiple granularities (document, section, entity)
* Empirical validation needed
  * Test embedding similarity between documents and their summaries
  * Validate if similarity scores correlate with summary quality
  * Experiment with different embedding types/models
  * Measure effectiveness for different document types
* Potential uses
  * Quick first-pass relationship detection
  * Summary quality validation
  * Automated anomaly detection (very dissimilar summary might indicate issues)
  * Enhanced search capabilities
* Integration approach
  * Store embeddings alongside summaries
  * Multiple embedding types per document
    - Full document embedding
    - Section/chunk embeddings
    - Entity-specific embeddings
    - Summary embeddings
  * Use for quick filtering before expensive LLM operations
* Research questions
  * Impact of YAML structure on summary embeddings
  * Handling length disparities between docs and summaries
  * Best chunking strategy for partial embeddings
  * Most effective similarity metrics
  * Encoding could be float32 or something else:
    https://huggingface.co/blog/embedding-quantization
    Binary supposedly is almost as good with a 32x reduction in costs?
* Caveats
  * Only judges similarity so only works for certain relationships.

### Cost Management
* Token usage tracking ✓
  * Token counts tracked for all LLM operations
  * Stored in both QueryContext and DocumentSummaryFile
  * Usage stats available per operation
  * Ready for cost analysis and optimization
* Model selection optimization
  * Use cheap models (Claude Haiku, potentially Llama) for summarization
  * Reserve expensive models (Claude Sonnet) for complex queries
  * Consider adding mid-tier model option for medium complexity tasks
* Caching strategy
  * Cache common queries and relationships
  * Intelligent invalidation based on document changes
  * Store embeddings for reuse

### UI Development
* Current vanilla JS approach
  * Pros: Simple, fast to prototype, full control
  * Cons: Less ecosystem support, harder to maintain
  * Continue with this for prototype phase
* Future considerations
  * Could migrate to lightweight framework like Preact if needed
  * Focus on functionality over aesthetics initially
  * Add basic styling for demo-ability
* Essential features
  * Document relationship visualization
  * Query interface with context selection
  * Summary and metadata viewing
  * Manual relationship management
  * Cost/usage tracking display

### Technical Improvements

#### Testing
* Unit tests
  * Core business logic
  * Document processing
  * Query handling
* Integration tests
  * End-to-end query flows
  * Document relationship mapping
* Test data generation
  * Sample document sets
  * Known relationship patterns

#### Error Handling
* API failure recovery
  * Retry strategies
  * Fallback models
  * User feedback
* Invalid document handling
* Relationship loop detection
* Token limit management

#### Document Support
* Format expansion
  * PDF with text extraction
  * Word documents
  * Structured data (CSV, JSON, YAML)
  * Image OCR (future consideration)
* Semantic handling
  * Domain-specific handling (financial, medical, technical)
  * Custom summarization strategies per type
  * Relationship detection rules per type
* Code analysis
  * Expand to classes, interfaces, types
  * Package/dependency analysis
  * Architecture inference
  * Cross-file relationship detection

### Alternative LLM Integration
* Local model support
  * Llama integration for cheaper operations
  * Evaluate other open models
  * Consider hybrid approach (local+cloud)
* Model selection criteria
  * Cost vs accuracy tradeoffs
  * Task-specific selection
  * Fallback chains

## Implementation Notes

### Current Status
* Basic document analysis working
* Simple UI partially implemented
* Model selection implemented, but hardcoded
* Summary storage working
* Token usage tracking implemented and tested
* Cost tracking data structure ready
* Holding off on adding entrypoints - just use tests for now

### Near-term TODOs
1. ~~Add token tracking~~ ✓ Complete
2. Implement basic relationship detection
3. Enhance error handling
4. Add unit tests
5. Expand code analysis
6. Implement document groups in UI
7. Add cost tracking display
8. Design and run embedding experiments
9. Implement initial embedding storage

### Questions to Resolve
* Best approach for embedding generation and storage
* Optimal caching strategy
* How to handle very large document sets
* Security considerations for document access
* Impact of document format on embedding effectiveness
* Best evaluation metrics for summary quality
* Can transformers.js be used for summarization?
* What cost thresholds should trigger model switching?
* How to optimize token usage without sacrificing quality?
* Should we implement automatic cost-based model selection?

### Future Considerations
* Multi-user support
* API for external integration
* Enhanced visualization tools
* Real-time collaboration features

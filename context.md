# Development Context for Cognito
## Vision
Create an intelligent document analysis system that understands relationships between documents and can efficiently analyze them using a combination of LLM and traditional approaches.

## Core Goals

### Smart Document Context Selection
* Primary context specification
  * Allow specifying primary document(s) for each query
  * Weight relevance based on relationships first, similarity second
  * Consider query-specific relationship importance

* Document-Focused Mode
  * Queries interpreted as document modifications
  * Context stays focused on single document evolution
  * Previous queries discarded to maintain small context
  * Ideal for iterative document development:
    - TODO lists / task management
    - Document drafting and revision
    - Specification development
    - Project planning
  * Benefits:
    - Reduced token usage
    - More focused/coherent output
    - Clear document history
    - Better handling of long-running tasks

### Document Relationship Mapping
* Key Competitive Advantage
  * Most systems only use semantic similarity (embeddings)
  * Our approach: combine similarity with explicit relationships
  * Better context selection through relationship understanding
  * More nuanced document connections than pure similarity

* Relationship Types
  * Implementation relationships (code implements spec)
  * Reference relationships (doc cites/refers to another)
  * Dependency relationships (changes impact related docs)
  * Version relationships (drafts, revisions, updates)
  * Component relationships (part-of, contains, extends)
  * Process relationships (precedes, follows, blocks)
  
* Detection Strategy
  * Start with explicit relationships (cheaper/more reliable)
    - Directory structure
    - File naming patterns
    - Reference patterns (imports, links, citations)
  * Add semantic similarity as enhancement
    - Use embeddings to suggest potential relationships
    - Validate relationships with explicit checks
    - Store in vector DB for efficient lookup
  * Allow manual definition/correction
    - User-defined relationships with context
    - Relationship strength scoring
    - Override automatic detection when needed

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

### Toolset: Git Evaluation
* Use LLM to evaluate contributions of ICs.
  * Focus on programmers.
  * Use git commits. Ideally also use PR comments, docs, and communications.
* Analyze each unit then collect those together to analyze everything together.
  * Measure impact of each individual.
* Impact is measured against a project or organizational goal.
* Future needs:
  * New document type for git commits, so summaries of commits can be used sensibly
    * Hooked-up to overall eval so user can dig into reasoning behind evaluations
    * Need ability to override evaluations - maybe offer custom prompt for a commit?
    * When a commit has an extreme evaluation, optionally re-do it on a better LLM.
  * Ensure co-authorship of commits is recorded and used

#### Current
* Evaluates each commit in a given git repo, over a given time period.
* Then combines the evaluations for overall judgment.
* TODO: step to combine identities (ex: "robert" and "Robert E. Davidson III")
  * Current prompt occasionally does this, but it's sporadic
* TODO: time period is just wrong; need to grab and include that directly
* TODO: handle overlarge commits better than simply skipping them
* TODO: summaries need to be marked with the repository and project
  * Also that means that the new document type will be associable with these
* TODO: run against exhortos git repo, for diana and her lead dev


    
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
  * Llama integration for cheaper operations UPDATE: works well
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

# Wider World
## Competition

* https://mem0.ai/ 

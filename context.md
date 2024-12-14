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
* DONE: step to combine identities (ex: "robert" and "Robert E. Davidson III")
* DONE: time period is just wrong; need to grab and include that directly
* DONE: handle overlarge commits better than simply skipping them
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
* poppy? whiteboard, semantic web, context into llm
* https://www.groundx.ai/
* https://steady.space/
* https://openwebui.com/

## Meetings
### Cedric 2024-12-12

* Meeting agendas need to be built from meetings
  * FATHOM extracts and summarizes
  * Cedric then copies the summary into email, with some manual adjustments
* team apps exist but suck
  * teamwork.com, astra, asana, jira
  * tickets are made manually - no AI assistance
* cedric's job is to ensure every ticket is correct
  * basic stuff like "tag things" and "include estimates"
  * also to ensure weird stuff is fine - like client constraints
  * also intervene with people are blocked or whatever
* tracking time when doing client tasks. gotta be quick on it
  * app used is "harvest" (not toggl)
  * down to the quarter-hour
  * can generate reports that show sub-tasks as well, to see costs
  * gotta big on top of it because otherwise devs will work for 8 hours on a task
  * huge part of job is justifying costs
* high-level tasks
  * must be administrative and value-based
  * non-technical - audience is clients, managers, execs
  * Cedric adds additional info like "check in after xyz"
  * some come from emails. would be better if they could be translated from email-speak to task-speak
* slack
  * 1+ channels per client
  * slack used for putting links to teamwork/project management app
  * used to memorialize updates
  * also for talking to client (e.g. CTO)
  * mostly used for async updates
* slab
  * kinda like google drive, for doc collab.
    * project management, notes
  * also used for technical documentation, like how to format a PR
  * used as a knowledge base
  * also has working documents
  * (ASIDE: good candidate for embeddings)
  * must restrict knowledge by access
    * internal engineers should not see some docs
    * clients have no slab access, just to teamwork
      * but teamwork can also have private tasks
* google
  * store contracts and such in google drive

user stories
* tell me anything remaining or blocking
* all comments about xyz
* would be cool if each project had its own "chat"
  * all relevant context
    * emails, docs
    * integrtion with teamwork
  * do not retain all of the chat back-and-forth, just the important bits
* cannot trust team (except audrey) to just do what they should
  * cedric has to intervene or there are emergencies
  * maybe the LLM acts as context and attention towards these details?
* pull tasks from communications
* use calendars because it's hard to remember tasks
  * but calendars aren't best for everything
  * better to have an LLM tell you. maybe text?
* get docs with prompt results
* write contracts, rates, accounts receivable
  * each task is just too much because cedric is one man, not a full team
* todo list
  * share with audrey
  * organize by impact
* PROBLEM - costs
  * give a lot of work away for free due to comms issues
  * estiamte, approval, expectation. can't justify more than 20% overage w/o approval
  * have to pay out to employee/contractor anyway
  * necessary to save face but costly
  * cedric's job includes defending agreements w/o sounding like an asshole
  * referring back to the contract is aggressive and not received well
* scope creep
  * gotta stop it! based on contract
  * good to know if request is outside of scope
  * changes go through online form or email or meeting recorded & analyzed (w/ FATHOM)
* everything MUST be recorded in teamwork to be billable
  * it's basically the company's brain

most time used
* prepping for calls
* being on calls
* trying to move stuff forward
* emails
  * Spark - collab on emails
  * chatgpt w/ prompt
  * can take 1.5 hours to write (not good at sales, second-guess, lots of rewrites)
  * 5 emails sent today. can be 10
  * IDEA: grab all related emails, dump them into one file, upload to claude, ask questions of sonnet
  * they use google, so gmail. need to use their api?
  * email templates suck. too easy to sound robotic
  * cedric's job is sales-oriented. clients need to like him
  * but still need short turn-around to respond to boring/rote emails
    * use LLM to respond faster and better

weird idea
* multiplayer, build doc, communicate. use llm to construct context
* like wave but not a wiki

ACTIONABLE
* Scope creep detector
  * Given contracts and agreements (email, etc), tell me if this request is in-scope or not.
  * A lot of scope is not defined because discovery is expensive.
  * I need: contracts and other related docs for scope, and some request that are in and out of scope.
* Scope figure-outer
  * Given a vague description, refine it into concrete constraints / scope.
  * Iteratively refine with discussion with client, developers, and other stakeholders.
  * Get fed real data on how scope changes, to provide better understanding and better contracts.

Idea: filter for client requests
* task intake
* refine requests to make them make more sense
* call out any needed clarifications
  * especially obvious ones
  * ex: "I want the button to be red" -> "please give me URL for button and which button on page"

Idea: time estimator
* how long should this task usually take?
* how long is it justified to take?
  * can use this value if unsure


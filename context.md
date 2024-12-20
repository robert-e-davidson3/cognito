# Development Context for Cognito

## Vision
Create an intelligent document analysis system that understands relationships between documents and can efficiently analyze them using a combination of LLM and traditional approaches.

## Core Goals

### Smart Document Context Selection
- Primary context specification
  - Allow specifying primary document(s) for each query
  - Weight relevance based on relationships first, similarity second
  - Consider query-specific relationship importance

- Document-Focused Mode
  - Queries interpreted as document modifications
  - Context stays focused on single document evolution
  - Previous queries discarded to maintain small context
  - Ideal for:
    - TODO lists / task management
    - Document drafting and revision
    - Specification development
    - Project planning
  - Benefits:
    - Reduced token usage
    - More focused/coherent output
    - Clear document history
    - Better handling of long-running tasks

### Document Relationship Mapping
- Key Competitive Advantage
  - Most systems only use semantic similarity (embeddings)
  - Our approach combines similarity with explicit relationships
  - Better context selection through relationship understanding
  - More nuanced document connections than pure similarity

- Relationship Types
  - Implementation relationships (code implements spec)
  - Reference relationships (doc cites/refers to another)
  - Dependency relationships (changes impact related docs)
  - Version relationships (drafts, revisions, updates)
  - Component relationships (part-of, contains, extends)
  - Process relationships (precedes, follows, blocks)

- Detection Strategy
  - Start with explicit relationships
    - Directory structure
    - File naming patterns
    - Reference patterns (imports, links, citations)
  - Add semantic similarity as enhancement
    - Use embeddings to suggest potential relationships
    - Validate relationships with explicit checks
    - Store in vector DB for efficient lookup
  - Manual definition/correction support
    - User-defined relationships with context
    - Relationship strength scoring
    - Override automatic detection when needed

### Embeddings Strategy
- Purpose and Benefits
  - Fast O(n) relationship detection vs O(n²) pairwise comparison
  - Cached reuse for efficiency
  - Support for multiple granularities (document, section, entity)

- Empirical Validation Needed
  - Test embedding similarity between documents and summaries
  - Validate if similarity scores correlate with summary quality
  - Experiment with different embedding types/models
  - Measure effectiveness for different document types

- Integration Approach
  - Store embeddings alongside summaries
  - Multiple embedding types per document
    - Full document embedding
    - Section/chunk embeddings
    - Entity-specific embeddings
    - Summary embeddings
  - Use for quick filtering before expensive LLM operations

- Research Questions
  - Impact of YAML structure on summary embeddings
  - Handling length disparities between docs and summaries
  - Best chunking strategy for partial embeddings
  - Most effective similarity metrics
  - Encoding efficiency (float32 vs binary)
    - Binary encoding shows promise with 32x reduction in costs

- Caveats
  - Only judges similarity so only works for certain relationships

### Cost Management
- Token Usage Tracking ✓
  - Token counts tracked for all LLM operations
  - Stored in both QueryContext and DocumentSummaryFile
  - Usage stats available per operation
  - Ready for cost analysis and optimization

- Model Selection Optimization
  - Use cheap models (Claude Haiku, potentially Llama) for summarization
  - Reserve expensive models (Claude Sonnet) for complex queries
  - Consider adding mid-tier model option for medium complexity tasks

- Caching Strategy
  - Cache common queries and relationships
  - Intelligent invalidation based on document changes
  - Store embeddings for reuse

### UI Development
- Current Vanilla JS Approach
  - Pros: Simple, fast to prototype, full control
  - Cons: Less ecosystem support, harder to maintain
  - Continue with this for prototype phase

- Future Considerations
  - Could migrate to lightweight framework like Preact if needed
  - Focus on functionality over aesthetics initially
  - Add basic styling for demo-ability

- Essential Features
  - Document relationship visualization
  - Query interface with context selection
  - Summary and metadata viewing
  - Manual relationship management
  - Cost/usage tracking display

### Git Analysis Toolset
- Purpose: Evaluate contributions of ICs with focus on programmers
- Data Sources
  - Git commits
  - PR comments
  - Documentation
  - Communications
- Future Needs
  - New document type for git commits with:
    - Summary integration for evaluation reasoning
    - Ability to override evaluations with custom prompts
    - Optional re-evaluation of extreme cases using better LLM
  - Co-authorship tracking and evaluation
- Analysis Approach
  - Analyze each unit then aggregate for overall analysis
  - Measure impact against project/organizational goals

Current Status:
- Evaluates commits over specified time period
- Combines identity variations (e.g., "robert" and "Robert E. Davidson III")
- Handles overlarge commits via chunking
- Time period handling implemented

TODO:
- Mark summaries with repository and project
- Run analysis against exhortos git repo

### Technical Improvements

#### Testing
- Unit Tests
  - Core business logic
  - Document processing
  - Query handling
- Integration Tests
  - End-to-end query flows
  - Document relationship mapping
- Test Data Generation
  - Sample document sets
  - Known relationship patterns

#### Error Handling
- API Failure Recovery
  - Retry strategies
  - Fallback models
  - User feedback
- Invalid Document Handling
- Relationship Loop Detection
- Token Limit Management

#### Document Support
- Format Expansion
  - PDF with text extraction
  - Word documents
  - Structured data (CSV, JSON, YAML)
  - Image OCR (future consideration)
- Semantic Handling
  - Domain-specific processing
  - Custom summarization strategies
  - Relationship detection rules
- Code Analysis
  - Classes, interfaces, types
  - Package/dependency analysis
  - Architecture inference
  - Cross-file relationship detection

### Alternative LLM Integration
- Local Model Support
  - Llama integration works well for cheaper operations
  - Evaluate other open models
  - Consider hybrid approach (local+cloud)
- Model Selection Criteria
  - Cost vs accuracy tradeoffs
  - Task-specific selection
  - Fallback chains

## Implementation Notes

### Current Status
- Basic document analysis working
- Simple UI partially implemented
- Model selection implemented (hardcoded)
- Summary storage working
- Token usage tracking implemented/tested
- Cost tracking data structure ready
- Using tests for entrypoints currently

### Near-term TODOs
1. ✓ Add token tracking
2. Implement basic relationship detection
3. Enhance error handling
4. Add unit tests
5. Expand code analysis
6. Implement document groups in UI
7. Add cost tracking display
8. Design and run embedding experiments
9. Implement initial embedding storage

### Outstanding Questions
- Best approach for embedding generation/storage
- Optimal caching strategy
- Handling very large document sets
- Security considerations for document access
- Impact of document format on embedding effectiveness
- Best evaluation metrics for summary quality
- Potential use of transformers.js for summarization
- Cost thresholds for model switching
- Token usage optimization strategy
- Automatic cost-based model selection implementation

### Future Considerations
- Multi-user support
- API for external integration
- Enhanced visualization tools
- Real-time collaboration features

## Meetings

### Cedric 2024-12-12
- Meeting agendas need to be built from meetings
  - FATHOM extracts and summarizes
  - Cedric then copies the summary into email, with manual adjustments
- Team apps exist but are problematic
  - teamwork.com, astra, asana, jira
  - tickets are made manually - no AI assistance
- Cedric's job includes:
  - Ensuring every ticket is correct (tags, estimates, client constraints)
  - Intervening when people are blocked
  - Justifying costs
  - Sales-oriented client interactions
- Time tracking requirements
  - Using "harvest" (not toggl)
  - Must track to quarter-hour
  - Reports can show sub-tasks with costs
  - Need to monitor to prevent over-work on tasks
  - Cost justification is critical
- High-level tasks must be:
  - Administrative and value-based
  - Non-technical for clients/managers/execs
  - Cedric adds notes like "check in after xyz"
  - Some come from emails - would be better if translated from email-speak to task-speak
- Tools in use:
  - Slack
    - 1+ channels per client
    - Links to teamwork/project management
    - Memorializes updates
    - Client communication (e.g. CTO)
    - Mostly async updates
  - Slab
    - Like google drive for doc collab
    - Project management, notes
    - Technical documentation
    - Knowledge base
    - Working documents
    - Must restrict knowledge by access
      - Internal engineers restricted from some docs
      - Clients have no slab access, just teamwork
      - Teamwork can have private tasks
  - Google Drive
    - Stores contracts and such
- Key Problems
  - Cannot trust team (except audrey) to just do what they should
    - Cedric has to intervene or there are emergencies
    - Maybe LLM acts as context and attention towards details?
  - Tasks get lost
    - Pull tasks from communications
    - Use calendars but they aren't ideal for everything
    - Better to have LLM tell you, maybe via text
  - Cost overruns
    - Give away work for free due to comms issues
    - Can't justify more than 20% overage without approval
    - Still have to pay employee/contractor
    - Need to defend agreements tactfully
  - Scope creep
    - Must be stopped based on contract
    - Need to know if request is outside scope
    - Changes go through form/email/meeting
    - Everything MUST be in teamwork to be billable

Time Usage:
- Prepping for calls
- Being on calls
- Moving things forward
- Emails
  - Using Spark for email collab
  - Using ChatGPT with prompt
  - Can take 1.5 hours to write
  - 5-10 emails per day
  - Need to use Gmail API
  - Templates are too robotic
  - Need fast response to routine emails while maintaining personalization

Ideas Discussed:
- Multiplayer doc building with LLM context
- Scope creep detector using contracts/agreements
- Task intake filter for refinement
- Time estimation based on historical data
- Integration with multiple data sources for context

## Competition Research
- mem0.ai
- poppy (whiteboard, semantic web, context into llm)
- groundx.ai
- steady.space
- openwebui.com

## Integration Requirements (from Cedric Meeting 2024-12-12)

### Meeting/Task Management
- Extract and summarize meeting agendas
- Assist with ticket creation and management
- Ensure ticket correctness (tags, estimates, constraints)
- Track time for client tasks (quarter-hour precision)
- Support administrative and value-based task tracking
- Handle task translation from email communications

### Communication Tools
- Harvest integration
  - Time tracking by quarter-hour increments
  - Sub-task cost reporting
  - Task duration monitoring
  - Cost justification support
- Slack integration
  - Client-specific channels
  - Project management app links
  - Async updates
- Slab integration
  - Project management/notes
  - Technical documentation
  - Knowledge base access control
- Google Drive integration
  - Contract storage
  - Document collaboration

### Priority Features
- Project-specific chat contexts
  - Include emails, docs, project management integration
  - Retain important information while filtering noise
- Task extraction from communications
- Calendar integration for task management
- Document prompt results
- Contract/rate management
- Cost tracking and justification
- Scope management
  - Contract adherence
  - Change request tracking
  - Billable work documentation

### Actionable Items
1. Scope Creep Detector
   - Analyze contracts/agreements against requests
   - Handle undefined scope scenarios
   - Track scope evolution

2. Scope Refinement Tool
   - Convert vague descriptions to concrete constraints
   - Support iterative refinement with stakeholders
   - Learn from historical scope changes

3. Request Filter
   - Task intake processing
   - Request refinement
   - Clarification identification

4. Time Estimation
   - Standard task duration assessment
   - Justifiable time allocation
   - Historical data learning

# Ideas

- Back-and-forth between LLMs to:
    - compete / antagonize to check quality or
    - use different amounts of info and different quality LLMs
        - specifically I imagine giving haiku a prompt and files,
          plus possibly metadata (overall, files, dirs, etc),
          then having it tell me which files likely are most useful.
          then giving those files to the quality LLM

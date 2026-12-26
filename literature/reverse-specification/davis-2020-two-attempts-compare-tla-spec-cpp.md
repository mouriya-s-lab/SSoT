# Two Attempts to Compare a TLA+ Specification with a C++ Implementation: One Failure, One Success

This note summarizes the blog post *"Two attempts to compare a TLA+ spec with a C++ implementation"* published on August 30, 2020 by MongoDB engineer A. Jesse Jiryu Davis (<https://emptysqua.re/blog/extreme-modelling-in-practice/>). As the post's abstract explains, the MongoDB team tested two approaches for verifying whether code conforms to its specification—one worked, and one did not—with detailed findings published at VLDB 2020. The summary addresses four concrete questions: why MongoDB worried that its TLA+ specifications and C++ implementations would diverge; where the team found candidate conformance-testing methods; which technique each of the two case studies used, and which succeeded or failed; and what explains the contrasting outcomes.

## Background: Specifications and Implementations Can Diverge

MongoDB uses TLA+ to write formal specifications for protocols in MongoDB Server and MongoDB Realm Sync. While formal specifications increased the team's confidence in protocol correctness, they introduced a new uncertainty: whether the C++ implementation genuinely conforms to the specification. Because both the specification and the implementation evolve over time, even an initially conforming pair can gradually drift apart.

## Source of the Methods: eXtreme Modelling

Davis and his colleagues Max Hirschhorn and Judah Schvimer sought a way to check specification–implementation conformance continuously. They turned to the 2011 paper *Concurrent Development of Model and Implementation* (arXiv:1111.2826), which proposed several testing techniques as part of a software development methodology called "eXtreme Modelling." The team selected two of these techniques and ran one industrial case study on each, reporting the results in their VLDB 2020 paper *eXtreme Modelling in Practice*.

## Case Study 1: Model-Based Trace-Checking (Failure)

The first case study attempted to verify that MongoDB Server conforms to its TLA+ specification using **model-based trace-checking**. The workflow collected execution traces from the server while running fuzz tests against it, then checked whether each recorded trace was permitted by the specification.

This effort ended in failure: the engineering effort required outweighed its value, and the team canceled the project. The VLDB paper documents three factors that caused the failure and outlines what the team would do differently if they tried again.

## Case Study 2: Model-Based Test-Case Generation (Success)

The second case study verified that MongoDB Realm Sync conforms to its TLA+ specification using **model-based test-case generation**. The team enumerated all behaviors of the specification and generated a C++ unit test for each behavior to check whether the implementation matched it.

This project succeeded, achieving 100% branch coverage of the specified algorithm. The VLDB paper compares this case study directly against the model-based trace-checking attempt and explains why test-case generation succeeded where trace-checking failed.

## Intended Audience and Takeaway

Davis invited readers to attend the VLDB 2020 presentation and discussion, noting that the paper is aimed at engineers who write formal specifications for industrial software systems: it introduces two practical conformance-testing techniques and uses MongoDB's firsthand experience to help practitioners replicate what worked and avoid what did not.

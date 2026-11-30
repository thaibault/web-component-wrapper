// #!/usr/bin/env babel-node
// -*- coding: utf-8 -*-
/** @module web */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {
    CompilationResult,
    EvaluationResult,
    KnownEventName,
    KnownWindowEventMap,
    Mapping,
    PositiveEvaluationResult,
    PlainObject,
    TemplateFunction
} from 'clientnode'

import type {
    AttributesReflectionConfiguration,
    CallbackScope,
    CompiledDomNodeTemplateItem,
    CompilerOptions,
    ComponentAdapter,
    DomNodeToCompiledTemplateMap,
    EventCallbackMapping,
    EventMapper,
    EventMapping,
    EventToPropertyMapping,
    NormalizedAttributesReflectionConfiguration,
    PropertiesConfiguration,
    PropertyConfiguration,
    RenderState,
    ScopeDeclaration,
    WebComponentAPI
} from './type'

import {
    camelCaseToDelimited,
    compile,
    convertPlainObjectToMap,
    copy,
    delimitedToCamelCase,
    evaluate,
    extend,
    isFunction,
    isObject,
    Logger,
    lowerCase,
    NOOP,
    replace,
    represent,
    timeout,
    unique,
    unwrap,
    UTILITY_SCOPE,
    UTILITY_SCOPE_NAMES
} from 'clientnode'
import {
    any,
    array,
    arrayOf,
    boolean,
    element,
    elementType,
    exact,
    func,
    instanceOf,
    node,
    number,
    object,
    objectOf,
    oneOf,
    oneOfType,
    shape,
    string,
    symbol
} from 'clientnode/property-types'

import property from './decorator'
// endregion
export const log = new Logger({name: 'web-component-wrapper.web'})
/**
 * Derives a valid custom element tag name from given component name. Custom
 * element names have to contain a hyphen, so "web-" is prepended to names
 * without one.
 * @param name - Component name to derive tag name from.
 * @returns Determined tag name.
 */
export const determineTagName = (name: string): string => {
    const tagName: string = camelCaseToDelimited(name)

    return tagName.includes('-') ? tagName : `web-${tagName}`
}
/*
    NOTE: We mock HTMLElement to be able to load this class and derived one
    into node environments.
*/
export const GenericHTMLElement: typeof HTMLElement =
    (typeof HTMLElement === 'undefined') ?
        // eslint-disable-next-line @typescript-eslint/no-extraneous-class
        (class HTMLElement {}) as unknown as typeof HTMLElement :
        HTMLElement
/**
 * Generic web component to render a content against instance-specific values.
 * @property applyRootBinding - If determined itself as root declarative event
 * and property bindings will be applied to itself.
 * @property content - Content to render when changes happened.
 * @property determineRootBinding - If checked this component determines if it
 * is a root component (not wrapped by another web-component).
 * @property shadowDOM - Configures if a shadow dom should be used during
 * web-component instantiation. Can hold initialize configuration.
 * @property observedAttributes - Attribute names to observe for changes.
 * @property controllableProperties - A list of controllable property names.
 * @property eventToPropertyMapping - Explicitly defined output events (a
 * mapping of event names to a potential parameter to properties-transformer).
 * @property propertyAliases - A mapping of property names to be treated as
 * equal.
 * @property propertyTypes - Configuration defining how to convert attributes
 * into properties and reflect property changes back to attributes.
 * @property propertiesToReflectAsAttributes - An Item, List, or Mapping of
 * properties to reflect as attributes.
 * @property renderProperties - List of known render properties.
 * @property cloneSlots - Indicates whether to clone slot before to transclude
 * content into them. If a slot should be used multiple times (for example,
 * when it works as a template node.) they should be copied to avoid unexpected
 * mutations.
 * @property doRender - Configures whether this component instance should
 * evaluate its given body content.
 * @property evaluateSlots - Indicates whether to evaluate slot content when
 * before rendering them.
 * @property renderSlots - Indicates whether determined slots should be
 * rendered into root node.
 * @property trimSlots - Ignore empty text nodes while applying slots.
 * @property renderUnsafe - Defines default render behavior.
 * @property _name - Name to access instance-evaluated content or used
 * to derive default component name. This is also useful for logging.
 * @property _propertyAliasIndex - Internal alias index to quickly match
 * properties in both directions.
 * @property _propertiesToReflectAsAttributes - A mapping of property names to
 * set as attributes when they are set/updated. Uses a map to hold order and
 * determine if a property exists in constant runtime.
 * @property renderState - Holds data about currently running render state.
 * @property renderState.promise - Promise resolving when next rendering has
 * been finished.
 * @property renderState.pending - Indicates whether a rendering task is
 * performing.
 * @property renderState.resolve - Callback to trigger when rendering has been
 * finished.
 * @property childComponentInstances - List of direct child components (needed
 * to wait for them to finish dom manipulation).
 * @property batchAttributeUpdates - Indicates whether to directly update dom
 * after each attribute mutation or to wait and batch mutations after current
 * queue has been finished.
 * @property batchPropertyUpdates - Indicates whether to directly update dom
 * after each property mutation or to wait and batch mutations after current
 * queue has been finished.
 * @property batchUpdates - Indicates whether to directly perform a
 * re-rendering after changes on properties have been made.
 * @property batchedAttributeUpdateRunning - A boolean indicator to identify if
 * an attribute update is currently batched.
 * @property batchedPropertyUpdateRunning - A boolean indicator to identify if
 * a property update is currently batched.
 * @property batchedUpdateRunning - Indicates whether a batched render update
 * is currently running.
 * @param connectionRegistered - Indicates whether this component is connected
 * to DOM and could run its connectedCallback.
 * @param pendingAttributeUpdates - Holds pending attribute updates which
 * should be performed when the component is connected to DOM.
 * @property parentInstance - Parent component instance.
 * @property rootInstance - Root component instance.
 * @property scope - Render scope.
 * @property domNodeEventBindings - Holds a mapping from nodes with registered
 * event handlers mapped to their deregistration function.
 * @property domNodeTemplateCache - Caches template compilation results.
 * @property externalProperties - Holds currently evaluated or seen properties.
 * @property ignoreAttributeUpdateObservations - Indicates whether attribute
 * updates should be considered (usually only needed internally).
 * @property internalProperties - Holds currently evaluated properties which
 * are owned by this instance and should always be delegated.
 * @property outputEventNames - Set of determined output event names.
 * @property instance - Wrapped component instance.
 * @property isRoot - Indicates whether their exists another web-derived
 * component up the tree or not.
 * @property root - Hosting dom node.
 * @property runDomConnectionAndRenderingInSameEventQueue - Indicates whether
 * we should render initial dom immediately after the component is connected to
 * dom. Deactivating this allows wrapped components to detect their parents
 * since their parent-connected callback will be called before the children's
 * render method.
 * @property self - Back-reference to this class.
 * @property slots - Grabbed slots that where present in the connecting phase.
 */
export class Web<
    TElement = HTMLElement,
    ExternalProperties extends Mapping<unknown> = Mapping<unknown>,
    InternalProperties extends Mapping<unknown> = Mapping<unknown>
> extends GenericHTMLElement {
    // region properties
    static applyRootBinding = true
    static pendingRenderPromises: Array<Promise<string>> = []

    static content: unknown =
        '<slot>Please provide a template to transclude.</slot>'
    static determineRootBinding = true

    static shadowDOM: (
        boolean |
        null |
        {
            delegateFocus?: boolean
            mode: 'closed' | 'open'
        }
    ) = null

    static observedAttributes: Array<string> = []

    static controllableProperties: Array<string> = []
    static eventToPropertyMapping: EventToPropertyMapping | null = {}
    static propertyAliases: Mapping = {}
    static propertyTypes: PropertiesConfiguration = {
        onClick: func
    }
    static propertiesToReflectAsAttributes: AttributesReflectionConfiguration =
        []
    static renderProperties: Array<string> = ['children']

    static doRender = false
    static cloneSlots = false
    static evaluateSlots = false
    static renderSlots = true
    static trimSlots = true

    static renderUnsafe = false

    static _name = 'BaseWeb'
    static _propertyAliasIndex?: Mapping
    static _propertiesToReflectAsAttributes?:
        NormalizedAttributesReflectionConfiguration

    renderState: RenderState = {
        promise: Promise.resolve(''),
        pending: false,
        resolve: NOOP
    }

    // Constructor might be executed when accessed via child components.
    childComponentInstances: Array<Web> | undefined = []

    batchAttributeUpdates = true
    batchPropertyUpdates = true
    batchUpdates = true
    /*
        NOTE: We set these properties to true initially since we want to
        prevent any updates until the component is connected to dom.
    */
    batchedAttributeUpdateRunning = true
    batchedPropertyUpdateRunning = true
    batchedUpdateRunning = true

    connectionRegistered = false
    pendingAttributeUpdates: Array<() => void> = []

    parentInstance: null | Web = null
    rootInstance: Web
    hostDomNode:
        ShadowRoot | Web<TElement, ExternalProperties, InternalProperties>

    scope: Mapping<unknown> = {...UTILITY_SCOPE}

    domNodeEventBindings = new Map<Node | Window, EventCallbackMapping>()
    domNodeTemplateCache: DomNodeToCompiledTemplateMap = new Map()

    externalProperties = {} as ExternalProperties
    ignoreAttributeUpdateObservations = false
    internalProperties = {} as InternalProperties

    outputEventNames = new Set<string>()

    instance: null | {current?: ComponentAdapter} = null
    @property({type: boolean, writeAttribute: true})
        isRoot = true

    runDomConnectionAndRenderingInSameEventQueue = false

    readonly self = Web

    slots: Mapping<HTMLElement | undefined> & {default?: Array<Node>} = {}
    // endregion
    // region live cycle hooks
    /**
     * Initializes host dom content and properties.
     * @returns Nothing.
     */
    constructor() {
        super()

        this.prepareNewRenderingPromise()
        /*
            NOTE: We cannot use something like "this." e.g. "this.self" to
            determine class properties since instance properties like "self"
            may not set properly yet because this method is called during
            constructing this instance itself.
        */
        this.self = this.constructor as unknown as typeof Web

        if (!this.self._propertiesToReflectAsAttributes)
            this.self._propertiesToReflectAsAttributes =
                this.self.normalizePropertyTypeList(
                    this.self.propertiesToReflectAsAttributes
                )

        this.generateAliasIndex()

        // NOTE: Shadow root will be applied when rendering the first time.
        this.hostDomNode = this
        this.rootInstance = this

        /*
            NOTE: We define getter and setter at the end to avoid shadowing
            existing property names.
        */
        this.defineGetterAndSetterInterface()
    }
    /**
     * Triggered when ever a given attribute has changed and triggers to update
     * configured dom content.
     * @param name - Attribute name which was updates.
     * @param oldValue - Old attribute value.
     * @param newValue - New updated value.
     */
    attributeChangedCallback(
        name: string, oldValue: string, newValue: string
    ) {
        if (this.ignoreAttributeUpdateObservations || oldValue === newValue)
            return

        void this.onUpdateAttribute(name, newValue)
    }
    /**
     * Updates given attribute representation.
     * @param name - Attribute name which was updates.
     * @param newValue - New updated value.
     * @returns Promise resolving when attribute has been updated.
     */
    onUpdateAttribute(name: string, newValue: string): Promise<void> {
        const promise = new Promise<void>((resolve) =>
            this.pendingAttributeUpdates.push(() => {
                this.evaluateStringOrNullAndSetAsProperty(name, newValue)

                if (this.batchAttributeUpdates) {
                    if (!(
                        this.batchedAttributeUpdateRunning ||
                        this.batchedUpdateRunning
                    )) {
                        this.batchedAttributeUpdateRunning = true
                        this.batchedUpdateRunning = true

                        void timeout(() => {
                            this.batchedAttributeUpdateRunning = false
                            this.batchedUpdateRunning = false

                            void this.render('attributeChanged')
                        })
                    }
                } else
                    void this.render('attributeChanged')

                resolve()
            })
        )

        if (this.connectionRegistered)
            while (this.pendingAttributeUpdates.length)
                (this.pendingAttributeUpdates.shift() as () => void)()

        return promise
    }
    /**
     * Triggered when this component is mounted into the document.
     * Attaches event handler, grabs given slots, reflects external properties,
     * and enqueues first rendering.
     */
    connectedCallback() {
        // NOTE: Hack to support IE 11 here.
        try {
            (this as {isConnected: boolean}).isConnected = true
        } catch {
            // Ignore error.
        }
        this.connectionRegistered = true

        // NOTE: Can be overwritten during optional root determining.
        this.parentInstance = this
        this.rootInstance = this

        this.attachEventHandler()

        if (this.self.determineRootBinding) {
            this.determineRootBinding()

            if (
                this.parentInstance !== this &&
                this.parentInstance.childComponentInstances
            )
                this.parentInstance.childComponentInstances.push(this)
        }

        if (this.self.applyRootBinding && this.isRoot) {
            this.determineRenderScope()
            this.applyBinding(this, this.scope)
        }

        while (this.pendingAttributeUpdates.length)
            (this.pendingAttributeUpdates.shift() as () => void)()

        this.batchedAttributeUpdateRunning = false
        this.batchedPropertyUpdateRunning = false
        this.batchedUpdateRunning = false

        this.grabGivenSlots()

        this.reflectExternalProperties(this.externalProperties)

        if (this.runDomConnectionAndRenderingInSameEventQueue)
            void this.render('connected')
        else
            void timeout(() => {
                void this.render('connected')
            })
    }
    /**
     * Triggered when this component is unmounted from the document. Event
     * handlers will be removed and state updated accordingly.
     */
    disconnectedCallback() {
        this.unRender('disconnected')

        this.unregisterConnectionState()
    }
    // endregion
    // region getter/setter
    /**
     * Registers needed getter and setter to get notified about changes and
     * reflect them.
     */
    defineGetterAndSetterInterface(): void {
        const allPropertyNames: Array<string> = unique<string>(
            Object.keys(this.self.propertyTypes)
                .concat(
                    this.self._propertyAliasIndex ?
                        Object.keys(this.self._propertyAliasIndex) :
                        []
                )
        )

        for (const propertyName of allPropertyNames) {
            // If there already exists a local value, use them.
            if (Object.prototype.hasOwnProperty.call(this, propertyName))
                this.setPropertyValue(
                    /* eslint-disable @typescript-eslint/unbound-method */
                    propertyName, this[propertyName as keyof Web]
                    /* eslint-enable @typescript-eslint/unbound-method */
                )

            Object.defineProperty(
                this,
                propertyName,
                {
                    configurable: true,
                    get: (): unknown => this.getPropertyValue(propertyName),
                    set: (value: unknown) => {
                        this.setPropertyValue(propertyName, value)

                        this.triggerPropertySpecificRendering(
                            propertyName, value
                        )
                    }
                }
            )
        }
    }
    /**
     * Creates an index to match alias source and target against each other on
     * constant runtime.
     * @param name - Name to search an alternate name for.
     * @returns Found alias or "null".
     */
    getPropertyAlias(name: string): null | string {
        if (
            this.self._propertyAliasIndex &&
            Object.prototype.hasOwnProperty.call(
                this.self._propertyAliasIndex, name
            )
        )
            return this.self._propertyAliasIndex[name]

        return null
    }
    /**
     * Generic property getter. Forwards properties from the "properties"
     * field.
     * @param name - Property name to retrieve.
     * @returns Retrieved property value.
     */
    getPropertyValue(name: string): unknown {
        const result: unknown = (
            this.instance?.current?.properties &&
            (
                // NOTE: Base properties should not be shadowed.
                !Object.prototype.hasOwnProperty.call(
                    Web.propertyTypes, name
                ) ||
                Object.prototype.hasOwnProperty.call(
                    this.instance.current.properties, name
                )
            )
        ) ?
            this.instance.current.properties[name] :
            (this.internalProperties as Mapping<unknown>)[name] ??
            (this.externalProperties as Mapping<unknown>)[name]
        if (
            this.instance?.current?.state &&
            Object.prototype.hasOwnProperty.call(
                this.instance.current.state, name
            )
        )
            return this.instance.current.state[name]

        return result
    }
    /**
     * External property setter. Respects configured aliases.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    setExternalPropertyValue(name: string, value: unknown) {
        (this.externalProperties as Mapping<unknown>)[name] = value

        const alias: null | string = this.getPropertyAlias(name)
        if (alias)
            (this.externalProperties as Mapping<unknown>)[alias] = value
    }
    /**
     * Internal property setter. Respects configured aliases.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    setInternalPropertyValue(name: string, value: unknown) {
        (this.internalProperties as Mapping<unknown>)[name] = value

        const alias: null | string = this.getPropertyAlias(name)
        if (alias)
            (this.internalProperties as Mapping<unknown>)[alias] = value
    }
    /**
     * Generic property setter. Forwards field writes into internal and
     * external property representations.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    setPropertyValue(name: string, value: unknown) {
        this.reflectProperties({[name]: value} as ExternalProperties)
        this.setInternalPropertyValue(name, value)
    }
    /**
     * Triggers a new rendering cycle and respects property-specific state
     * connection.
     * @param name - Property name to write.
     * @param value - New value to write.
     */
    triggerPropertySpecificRendering(name: string, value: unknown): void {
        if (this.batchPropertyUpdates) {
            if (!(
                this.batchedPropertyUpdateRunning || this.batchedUpdateRunning
            )) {
                this.batchedPropertyUpdateRunning = true
                this.batchedUpdateRunning = true

                void timeout((): void => {
                    if (value !== undefined && this.isStateProperty(name)) {
                        void this.render('preStatePropertyChanged')

                        void timeout(() => {
                            this.setInternalPropertyValue(name, undefined)

                            this.batchedPropertyUpdateRunning = false
                            this.batchedUpdateRunning = false

                            void this.render('postStatePropertyChanged')

                            this.triggerOutputEvents()
                        })
                    } else {
                        this.batchedPropertyUpdateRunning = false
                        this.batchedUpdateRunning = false

                        void this.render('propertyChanged')

                        this.triggerOutputEvents()
                    }
                })
            }
        } else {
            const isStateProperty: boolean = this.isStateProperty(name)

            void this.render(
                isStateProperty ? 'preStatePropertyChanged' : 'propertyChanged'
            )

            if (value !== undefined && isStateProperty) {
                this.setInternalPropertyValue(name, undefined)

                void this.render('postStatePropertyChanged')
            }

            this.triggerOutputEvents()
        }
    }
    // endregion
    // region helper
    /// region utility
    /**
     * Marks the component as disconnected and resets its connection
     * registration state and grabbed slots.
     */
    unregisterConnectionState(): void {
        // NOTE: Hack to support IE 11 here.
        try {
            (this as {isConnected: boolean}).isConnected = false
        } catch {
            // Ignore error.
        }
        this.connectionRegistered = false

        this.slots = {}
    }
    /**
     * Deregisters all event listeners registered via "addSecureEventListener".
     */
    unregisterDomNodeEventBindings(): void {
        for (const map of this.domNodeEventBindings.values())
            for (const deregister of map.values())
                deregister()
    }
    //// region dom nodes
    /**
     * Binds properties and event handler to the given dom node.
     * @param domNode - Node to start traversing from.
     * @param scope - Scope to render property value again.
     * @param eventBindings - Indicates whether to bind event handler.
     * @param valueBindings - Indicates whether to bind attribute and property
     * values.
     */
    applyBinding(
        domNode: Node,
        scope: Mapping<unknown>,
        eventBindings = true,
        valueBindings = true
    ): void {
        if (!(domNode as Partial<HTMLElement>).getAttributeNames)
            return

        for (const attributeName of (domNode as HTMLElement).getAttributeNames(
        )) {
            let name: KnownEventName | undefined
            if (attributeName.startsWith('data-bind-'))
                name = attributeName.substring('data-bind-'.length) as
                    KnownEventName
            else if (attributeName.startsWith('bind-'))
                name = attributeName.substring('bind-'.length) as
                    KnownEventName

            if (name) {
                const value: null | string = (domNode as HTMLElement)
                    .getAttribute(attributeName)

                if (value === null)
                    continue

                if (
                    valueBindings &&
                    (
                        name.startsWith('attribute-') ||
                        name.startsWith('property-')
                    )
                ) {
                    const evaluated: EvaluationResult =
                        evaluate(value, {scope, binding: domNode})

                    if (evaluated.error) {
                        void log.warn(
                            'Error occurred during processing given',
                            `attribute binding "${attributeName}" on node:`,
                            domNode,
                            evaluated.error
                        )
                        continue
                    }

                    if (name.startsWith('attribute-'))
                        (domNode as HTMLElement).setAttribute(
                            name.substring('attribute-'.length),
                            (evaluated as PositiveEvaluationResult).result
                        )
                    else
                        /*
                            NOTE: Cast to "textContent" to have a writable
                            property here.
                        */
                        domNode[delimitedToCamelCase(
                            name.substring('property-'.length)
                        ) as 'textContent'] =
                            (evaluated as PositiveEvaluationResult).result
                } else if (eventBindings && name.startsWith('on-')) {
                    name =
                        delimitedToCamelCase(name.substring('on-'.length)) as
                            KnownEventName

                    scope = {
                        log,
                        event: undefined,
                        parameters: undefined,
                        ...scope
                    }
                    /*
                        NOTE: We pre-compile event listener since they should
                        usually be called more often than binded.
                    */
                    const compilation: CompilationResult = compile(
                        value, {scope, execute: true, binding: domNode}
                    )

                    if (compilation.error)
                        void log.warn(
                            'Error occurred during compiling given event',
                            `binding "${attributeName}" on node:`,
                            domNode,
                            compilation.error
                        )
                    else
                        this.addSecureEventListener(
                            domNode,
                            name,
                            (...parameters: Array<unknown>): void => {
                                scope.event = parameters[0]
                                scope.parameters = parameters

                                try {
                                    compilation.templateFunction(
                                        /*
                                            NOTE: We want to be sure to have
                                            the same ordering as we have for
                                            the scope names and to call
                                            internal registered getter by
                                            retrieving values. So simple using
                                            "...Object.values(scope)" is not
                                            appreciate here.
                                        */
                                        ...compilation.originalScopeNames.map(
                                            (name: string): unknown =>
                                                scope[name]
                                        )
                                    )
                                } catch (error) {
                                    void log.warn(
                                        'Error occurred during processing',
                                        'given event binding',
                                        `"${attributeName}" on node:`,
                                        domNode,
                                        `Given expression "${value}" could`,
                                        'not be evaluated with given scope',
                                        'names "' +
                                        compilation.scopeNames.join('", "') +
                                        `": ${represent(error)}`
                                    )
                                }
                            }
                        )
                }
            }
        }
    }
    /**
     * Binds properties and event handler to given, sibling, and nested nodes.
     * @param domNode - Node to start traversing from.
     * @param scope - Scope to render property value again.
     * @param renderSlots - Indicates whether to render nested elements of
     * slots (determined by an existing corresponding attribute).
     * @param eventBindings - Indicates whether to bind event handler.
     * @param valueBindings - Indicates whether to bind attribute and property
     * values.
     */
    applyBindings(
        domNode: Node | null,
        scope: Mapping<unknown>,
        renderSlots = true,
        eventBindings = true,
        valueBindings = true
    ) {
        while (domNode) {
            if (
                (domNode as Partial<HTMLElement>).attributes?.length &&
                (renderSlots || !(domNode as HTMLElement).getAttribute('slot'))
            )
                this.applyBinding(
                    domNode, scope, eventBindings, valueBindings
                )
            /*
                NOTE: Slots of nested custom components (recognized by their
                dash in name) should be rendered by their own.
            */
            if (!domNode.nodeName.toLowerCase().includes('-'))
                this.applyBindings(
                    domNode.firstChild,
                    scope,
                    true,
                    eventBindings,
                    valueBindings
                )

            domNode = domNode.nextSibling
        }
    }
    /**
     * Compiles given node content and their children. Provides a corresponding
     * map of compiled template functions connected to their (sub) nodes and
     * expected scope names.
     * @param domNode - Node to compile.
     * @param scope - Scope to extract names from.
     * @param options - Additional compile options.
     * @param options.filter - Callback to exclude some node from being
     * compiled.
     * @param options.ignoreComponents - Indicates if component properties
     * should be traversed or not.
     * @param options.ignoreNestedComponents - Indicates if nested components
     * should be traversed or not.
     * @param options.unsafe - Indicates if full HTML generation should be
     * allowed.
     * @returns Map of compiled templates.
     */
    compileDomNodeTemplate<NodeType extends Node = Node>(
        domNode: NodeType,
        scope: ScopeDeclaration = [],
        options: CompilerOptions = {}
    ): CompiledDomNodeTemplateItem | null {
        options = {
            ignoreComponents: true,
            ignoreNestedComponents: true,
            unsafe: this.self.renderUnsafe,
            ...options
        }
        const nodeName: string = domNode.nodeName.toLowerCase()
        /*
            NOTE: Slots of nested custom components (recognized by their dash
            in name) should be rendered / controlled by them on their own.
        */
        if (options.ignoreComponents && nodeName.includes('-'))
            return null

        if (options.unsafe) {
            let template: string =
                (domNode as unknown as HTMLElement).innerHTML

            if (
                !template &&
                (domNode as NodeType & {template: string}).template
            )
                template = (domNode as NodeType & {template: string}).template

            if (this.self.hasCode(template)) {
                const result: CompilationResult =
                    compile(`\`${template}\``, {scope})

                return {
                    domNode,
                    children: [],
                    error: result.error,
                    scopeNames: result.scopeNames,
                    template,
                    templateFunction: result.templateFunction
                }
            }

            return null
        }

        let template: null | string = null
        if (nodeName === '#text') {
            const content: null | string = domNode.textContent

            if (content && this.self.hasCode(content))
                template = content.replace(/&nbsp;/g, ' ').trim()
        }

        const children: Array<CompiledDomNodeTemplateItem> = []

        const result: CompiledDomNodeTemplateItem = {children, domNode}

        if (template) {
            const compilationResult: CompilationResult =
                compile(`\`${template}\``, {scope})

            result.error = compilationResult.error
            result.scopeNames = compilationResult.scopeNames
            result.template = template
            result.templateFunction = compilationResult.templateFunction
        }

        // Compile content of each nested node.
        let currentDomNode: ChildNode | null = domNode.firstChild
        while (currentDomNode) {
            if (!options.filter || options.filter(currentDomNode)) {
                const result = this.compileDomNodeTemplate(
                    currentDomNode,
                    scope,
                    {
                        ...options,
                        ignoreComponents: options.ignoreNestedComponents
                    }
                )

                if (result)
                    children.push(result)
            }

            currentDomNode = currentDomNode.nextSibling
        }

        return result
    }
    /**
     * Evaluates given compiled dom node template against given scope. Logs
     * compilation and evaluation errors as warnings.
     * @param options - Evaluation options.
     * @param scope - Scope to evaluate against.
     * @returns Evaluated string result or null.
     */
    evaluateCompiledDomNodeTemplate(
        options: CompiledDomNodeTemplateItem, scope: Mapping<unknown>
    ): null | string {
        const {domNode, error, templateFunction, scopeNames} = options

        if (!(templateFunction && scopeNames))
            return null

        if (error) {
            void log.warn(
                'Error occurred during compiling node content:',
                error
            )

            return null
        }

        let output: null | string = null

        try {
            output = templateFunction(...scopeNames.map(
                (name: string): unknown => scope[name]
            ))
        } catch (error) {
            void log.warn(
                `Error occurred when "${this.self._name}" is  running`,
                `"${String(templateFunction)}": with bound`,
                `names "${scopeNames.join('", "')}":`,
                `"${error as string}". Rendering node:`,
                domNode
            )
        }

        return output
    }
    /**
     * Compiles and evaluates given node content and their children. Replaces
     * each node content with their evaluated representation.
     * @param domNode - Node to evaluate.
     * @param scope - Scope to render against.
     * @param options - Compile options.
     * @param options.applyBindings - Indicates whether to apply bindings to
     * given dom nodes.
     * @param options.filter - Callback to exclude some node from being
     * compiled.
     * @param options.ignoreComponents - Indicates if component properties
     * should be traversed or not.
     * @param options.ignoreNestedComponents - Indicates if nested components
     * should be traversed or not.
     * @param options.domNodeTemplateCache - Yet compiled dom nodes to just
     * reference instead of recompiling.
     * @param options.unsafe - Indicates if full HTML generation should be
     * allowed.
     */
    evaluateDomNodeTemplate<NodeType extends Node = Node>(
        domNode: NodeType,
        scope: Mapping<unknown> = {},
        options: {
            applyBindings?: boolean
            domNodeTemplateCache?: DomNodeToCompiledTemplateMap
            filter?: (domNode: Node) => boolean
            ignoreComponents?: boolean
            ignoreNestedComponents?: boolean
            unsafe?: boolean
        } = {}
    ): void {
        options = {
            domNodeTemplateCache: this.domNodeTemplateCache,
            ignoreComponents: true,
            ignoreNestedComponents: true,
            unsafe: this.self.renderUnsafe,
            ...options
        }
        const domNodeTemplateCache = options.domNodeTemplateCache as
            DomNodeToCompiledTemplateMap

        if (!domNodeTemplateCache.has(domNode)) {
            const compilerOptions: CompilerOptions = {
                filter: options.filter,
                ignoreComponents: options.ignoreComponents,
                ignoreNestedComponents: options.ignoreNestedComponents,
                unsafe: options.unsafe
            }
            const compiledDomNode =
                this.compileDomNodeTemplate(domNode, scope, compilerOptions)
            if (compiledDomNode)
                domNodeTemplateCache.set(domNode, compiledDomNode)
        }

        if (domNodeTemplateCache.has(domNode)) {
            const compiledDomNode = domNodeTemplateCache.get(domNode) as
                CompiledDomNodeTemplateItem

            const output =
                this.evaluateCompiledDomNodeTemplate(compiledDomNode, scope)

            if (output !== null)
                if (
                    options.unsafe &&
                    (domNode as unknown as Element).innerHTML
                )
                    (domNode as unknown as Element).innerHTML = output
                else
                    domNode.textContent = output

            if (compiledDomNode.children.length) {
                /**
                 * Evaluates given compiled child nodes recursively and
                 * replaces their content with their evaluated representation.
                 * @param children - Compiled child nodes to evaluate.
                 */
                const evaluateChildDomNode = (
                    children: Array<CompiledDomNodeTemplateItem>
                ) => {
                    for (const childCompiledDomNode of children) {
                        const output =
                            this.evaluateCompiledDomNodeTemplate(
                                childCompiledDomNode, scope
                            )

                        if (output !== null)
                            childCompiledDomNode.domNode.textContent = output

                        if (childCompiledDomNode.children.length)
                            evaluateChildDomNode(childCompiledDomNode.children)
                    }
                }
                evaluateChildDomNode(compiledDomNode.children)
            }
        }

        if (options.applyBindings)
            this.applyBindings(domNode, scope)
    }
    /**
     * Adds an event listener to the given dom node so that it will be
     * deregistered when the component instance is destroyed.
     * @param domNode - Node to assign event handler to.
     * @param name - Event name.
     * @param handler - Callback to trigger when given event occurs.
     * @param options - Add event listener options.
     * @param removeOptions - Remove event listener options.
     * @returns Deregister function.
     */
    addSecureEventListener<EventName extends KnownEventName>(
        domNode: Node | Window,
        name: EventName,
        handler: (this: Window, event: KnownWindowEventMap[EventName]) => void,
        options?: boolean | AddEventListenerOptions,
        removeOptions?: EventListenerOptions
    ): () => void {
        /*
            NOTE: Has to be done before retrieving the event map since it may
            be removed when the old handler was the last one registered.
        */
        this.domNodeEventBindings.get(domNode)?.get(name)?.()

        if (!this.domNodeEventBindings.has(domNode))
            this.domNodeEventBindings.set(
                // eslint-disable-next-line func-call-spacing
                domNode, new Map<string, () => void>()
            )

        const eventMap =
            this.domNodeEventBindings.get(domNode) as EventCallbackMapping

        /**
         * Removes the registered event listener and its tracked binding unless
         * it has already been replaced by a successor. Empty event maps are
         * removed as well.
         */
        const deregister = () => {
            domNode.removeEventListener(
                name,
                handler as EventListenerOrEventListenerObject,
                removeOptions
            )

            // NOTE: An outdated deregister should not remove its successor.
            if (eventMap.get(name) === deregister)
                eventMap.delete(name)

            if (
                eventMap.size === 0 &&
                this.domNodeEventBindings.get(domNode) === eventMap
            )
                this.domNodeEventBindings.delete(domNode)
        }
        eventMap.set(name, deregister)

        domNode.addEventListener(
            name, handler as EventListenerOrEventListenerObject, options
        )

        return deregister
    }
    //// endregion
    /**
     * Determines initial root which initializes rendering digest.
     */
    determineRootBinding() {
        /*
            If this component is the root component, we have to trigger
            nested event handler by our own in global context since there is no
            parent doing that for us.
        */

        let currentElement: Node | null = this.parentNode
        while (currentElement) {
            const isComponent =
                currentElement instanceof Web ||
                currentElement.nodeName.includes('-') &&
                currentElement.nodeName !== '#document-fragment'

            const isInShadowDOM =
                currentElement.parentNode === null &&
                /* eslint-disable @typescript-eslint/no-base-to-string */
                currentElement.toString() === '[object ShadowRoot]'
                /* eslint-enable @typescript-eslint/no-base-to-string */

            if (isComponent) {
                /*
                    NOTE: Custom elements created by another copy of this
                    library are no "Web" instances of this realm but are
                    treated as parent components as well.
                */
                /* eslint-disable
                    @typescript-eslint/no-unsafe-class-instance-assignment
                */
                const component = currentElement as Web
                /* eslint-enable
                    @typescript-eslint/no-unsafe-class-instance-assignment
                */

                // Check whether we found the first parent component.
                if (this.rootInstance === this) {
                    this.parentInstance = component
                    /*
                        NOTE: There is at least one parent, so we can set
                        "isRoot" to "false".
                    */
                    this.setPropertyValue('isRoot', false)
                }

                this.rootInstance = component
            } else if (isInShadowDOM)
                /*
                    NOTE: Assume none root if determined a wrapped closed
                    shadow DOM.
                */
                this.setPropertyValue('isRoot', false)

            /*
                NOTE: Continue with the shadow root's host to find components
                which rendered us into their (even closed) shadow DOM.
            */
            currentElement = isInShadowDOM ?
                (currentElement as ShadowRoot).host :
                currentElement.parentNode
        }
    }
    /**
     * Checks if given content hast code (to compile and render).
     * @param content - Potential string with code inside.
     * @returns A boolean indicating whether given content has code.
     */
    static hasCode(content: unknown): boolean {
        return (
            // NOTE: First three conditions are only for performance.
            typeof content === 'string' &&
            content.includes('${') &&
            content.includes('}') &&
            /\${[\s\S]+}/.test(content)
        )
    }
    /**
     * Converts given the list, item, or map to a map (with ordering).
     * @param value - Attribute reflection configuration.
     * @returns Generated map.
     */
    static normalizePropertyTypeList(
        value: AttributesReflectionConfiguration
    ): NormalizedAttributesReflectionConfiguration {
        if (typeof value === 'string')
            value = [value]

        if (Array.isArray(value)) {
            const givenValue: Array<string> = value
            const newValue: NormalizedAttributesReflectionConfiguration =
                new Map<string, PropertyConfiguration>()
            // NOTE: Respect types of the concrete (derived) component.
            for (const name of givenValue)
                if (Object.prototype.hasOwnProperty.call(
                    this.propertyTypes, name
                ))
                    newValue.set(name, this.propertyTypes[name])

            return newValue
        }

        return convertPlainObjectToMap(value) as
            NormalizedAttributesReflectionConfiguration
    }
    /// endregion
    /// region events
    /**
     * Attaches event handler to keep in sync with nested components properties
     * states.
     */
    attachEventHandler() {
        if (this.self.eventToPropertyMapping === null)
            return

        /*
            NOTE: We only reflect properties by implicit determined events if
            their where no explicitly defined.
        */
        const somethingDefined: boolean =
            this.attachExplicitDefinedOutputEventHandler()

        this.attachImplicitDefinedOutputEventHandler(!somethingDefined)
    }
    /**
     * Attach explicitly defined event handler to synchronize internal and
     * external property states.
     * @returns Returns "true" if there are some defined and "false" otherwise.
     */
    attachExplicitDefinedOutputEventHandler(): boolean {
        if (!this.self.eventToPropertyMapping)
            return false

        // Grab all existing output to property definitions
        let result = false
        for (const name of Object.keys(this.self.eventToPropertyMapping))
            if (!Object.prototype.hasOwnProperty.call(
                this.internalProperties, name
            )) {
                result = true

                this.outputEventNames.add(name)

                this.setInternalPropertyValue(
                    name,
                    async (...parameters: Array<unknown>): Promise<void> => {
                        const result: Mapping<unknown> | null =
                            await this.reflectEventToProperties(
                                name, parameters
                            )

                        if (result)
                            parameters[0] = result
                        this.forwardEvent(name, parameters)
                    }
                )
            }

        return result
    }
    /**
     * Attach implicitly defined event handler to synchronize internal and
     * external property states.
     * @param reflectProperties - Indicates whether implicitly determined
     * properties should be reflected.
     */
    attachImplicitDefinedOutputEventHandler(reflectProperties = true) {
        // Determine all event handlers to inject
        for (const [name, type] of Object.entries(this.self.propertyTypes))
            if (
                !Object.prototype.hasOwnProperty.call(
                    this.internalProperties, name
                ) &&
                ([func, 'function'] as Array<PropertyConfiguration>)
                    .includes(type) &&
                !this.self.renderProperties.includes(name)
            ) {
                this.outputEventNames.add(name)

                this.setInternalPropertyValue(
                    name,
                    (...parameters: Array<unknown>) => {
                        if (reflectProperties)
                            void this.reflectEventToProperties(
                                name, parameters
                            )

                        this.forwardEvent(name, parameters)
                    }
                )
            }
    }
    /**
     * Triggers all identified events to communicate internal property / state
     * changes.
     */
    triggerOutputEvents() {
        for (const name of this.outputEventNames)
            this.forwardEvent(name, [this.externalProperties])
    }
    /**
     * Forwards given event as the native web event.
     * @param name - Event name.
     * @param parameters - Event parameters.
     * @returns False if event is cancelable, and at least one of the event
     * handlers which received event called "Event.preventDefault()",
     * otherwise true will be returned.
     */
    forwardEvent(name: string, parameters: Array<unknown>): boolean {
        if (name.length > 'onX'.length && name.startsWith('on'))
            name = lowerCase(name.substring(2))

        return this.dispatchEvent(
            new CustomEvent(name, {detail: {parameters}})
        )
    }
    /// endregion
    /// region slots
    /**
     * Renders component given slot contents into the given dom node. If
     * expected slots are not given but a fallback is specified, they will be
     * loaded into internal slot mapping.
     * @param targetDomNode - Target dom node to render slots into.
     * @param scope - Environment to render slots again if specified.
     */
    applySlots(targetDomNode: HTMLElement, scope: Mapping<unknown>): void {
        for (const domNode of Array.from(
            targetDomNode.querySelectorAll<HTMLSlotElement>('slot')
        )) {
            const name: null | string = domNode.getAttribute('name')
            if (name === null || name === 'default')
                if (this.slots.default) {
                    if (this.self.renderSlots) {
                        if (this.self.evaluateSlots)
                            for (const domNode of this.slots.default)
                                this.evaluateDomNodeTemplate(domNode, scope)

                        replace(domNode, this.slots.default, Web.trimSlots)
                    }
                } else
                    this.slots.default = unwrap(domNode)
                        .map((domNode: Node): Node =>
                            this.grabSlotContent(domNode)
                        )
            else if (this.slots[name]) {
                if (this.self.renderSlots) {
                    if (this.self.evaluateSlots)
                        this.evaluateDomNodeTemplate(this.slots[name], scope)

                    replace(domNode, this.slots[name], Web.trimSlots)
                }
            } else
                this.slots[name] = this.grabSlotContent(
                    unwrap(domNode)
                        .filter((domNode: Node): boolean =>
                            domNode.nodeName.toLowerCase() !== '#text'
                        )[0]
                ) as HTMLElement
        }
    }
    /**
     * Determines slot content from the given node.
     * @param slot - Node to grab slot content from.
     * @returns Determined slot.
     */
    grabSlotContent(slot: Node): Node {
        /*
            If real (template) code is wrapped in a "textarea" tag, unwrap it
            now. This extra wrapping can be used to avoid first dom rendering
            before template code has been evaluated.
        */
        const element: Element | null =
            (slot as Element).firstElementChild ? slot as Element : null
        if (
            element &&
            element.firstElementChild?.nodeName.toLowerCase() === 'textarea' &&
            (
                !element.firstElementChild.hasAttribute('data-no-template') ||
                element.firstElementChild.getAttribute('data-no-template') ===
                    'false'
            )
        ) {
            const content: string =
                (element.firstElementChild as HTMLTextAreaElement).value
            /*
                NOTE: These kinds of slots are always used as a template and
                should therefore be copied in every case.
                NOTE: A flat copy should suffice since we will replace nested
                content.
                NOTE: Remove template content in copied node to avoid rendering
                them before being evaluated. We cannot remove template code
                from the source node since this would make it impossible to
                re-instantiate this slot during whole component
                re-instantiation.
            */
            element.classList.remove('web-component-template')
            const newSlot: Element = element.cloneNode() as Element
            element.classList.add('web-component-template')
            newSlot.innerHTML = ''
            ;(newSlot as Element & {template: string}).template = content
            return newSlot
        }

        return this.self.cloneSlots ? slot.cloneNode(true) : slot
    }
    /**
     * Saves given slots.
     */
    grabGivenSlots(): void {
        this.slots = {}

        for (const slot of Array.from(this.querySelectorAll('[slot]'))) {
            // NOTE: This is how we avoid grabbing slots from nested components.
            let currentElement: Node | null = slot.parentNode
            let skip = true
            while (currentElement) {
                if (currentElement.nodeName.includes('-')) {
                    if (currentElement === this)
                        skip = false

                    break
                }

                currentElement = currentElement.parentNode
            }
            if (skip)
                continue

            const slotValue = slot.getAttribute('slot')?.trim()
            this.slots[slotValue ?? slot.nodeName.toLowerCase()] =
                this.grabSlotContent(slot) as HTMLElement
        }

        if (this.slots.default)
            this.slots.default =
                ([] as Array<Node>).concat(this.slots.default)
        else if (this.childNodes.length > 0)
            this.slots.default = Array.from(this.childNodes)
                .map((domNode: Node): Node => this.grabSlotContent(domNode))
        else
            this.slots.default = []
    }
    /// endregion
    /// region properties
    /**
     * Determines if a given property name exists in wrapped component state.
     * @param name - Property name to check if exists in state.
     * @returns Boolean result.
     */
    isStateProperty(name: string): boolean {
        return Boolean(
            this.instance?.current?.state &&
            (
                Object.prototype.hasOwnProperty.call(
                    this.instance.current.state, name
                ) ||
                this.instance.current.state.modelState &&
                Object.prototype.hasOwnProperty.call(
                    this.instance.current.state.modelState, name
                )
            )
        )
    }
    /**
     * Generates an alias to name and the other way around mapping if not
     * exists.
     */
    generateAliasIndex() {
        if (!this.self._propertyAliasIndex) {
            this.self._propertyAliasIndex = {...this.self.propertyAliases}
            // Align alias mapping for better performance while mapping them.
            for (const [name, value] of Object.entries(
                this.self._propertyAliasIndex
            ))
                if (!Object.prototype.hasOwnProperty.call(
                    this.self._propertyAliasIndex, value
                ))
                    this.self._propertyAliasIndex[value] = name
        }
    }
    /**
     * Reflects wrapped component state back to web-component's attributes.
     * @param properties - Properties to update in reflected attribute state.
     */
    reflectExternalProperties(properties: Partial<ExternalProperties>): void {
        /*
            NOTE: We can avoid an additional attribute parsing for
            reflections.
        */
        this.ignoreAttributeUpdateObservations = true
        for (const [name, value] of Object.entries(properties)) {
            this.setExternalPropertyValue(name, value)

            if (!this.isConnected)
                continue

            const attributeName: string = camelCaseToDelimited(name)
            if (this.self._propertiesToReflectAsAttributes?.has(name))
                switch (
                    this.self._propertiesToReflectAsAttributes.get(name)
                ) {
                case boolean:
                case 'boolean':
                    if (value) {
                        if (this.getAttribute(attributeName) !== '')
                            this.setAttribute(attributeName, '')
                    } else if (this.hasAttribute(attributeName))
                        this.removeAttribute(attributeName)
                    break
                case func:
                case 'function':
                    break
                case 'json':
                    if (value) {
                        const representation: string = JSON.stringify(value)
                        if (
                            representation &&
                            this.getAttribute(attributeName) !== representation
                        ) {
                            this.setAttribute(attributeName, representation)

                            break
                        }
                    }
                    if (this.hasAttribute(attributeName))
                        this.removeAttribute(attributeName)

                    break
                case number:
                case 'number':
                    if (typeof value === 'number' && !isNaN(value)) {
                        const valueAsString = String(value)
                        if (this.getAttribute(attributeName) !== valueAsString)
                            this.setAttribute(attributeName, valueAsString)
                    } else if (this.hasAttribute(attributeName))
                        this.removeAttribute(attributeName)

                    break
                case string:
                case 'string':
                    if (value) {
                        if (this.getAttribute(attributeName) !== value)
                            this.setAttribute(attributeName, value as string)
                    } else if (this.hasAttribute(attributeName))
                        this.removeAttribute(attributeName)

                    break
                case any:
                case array:
                case arrayOf:
                case element:
                case elementType:
                case instanceOf:
                case node:
                case object:
                case 'object':
                case objectOf:
                case shape:
                case exact:
                case symbol:
                default:
                    if (value) {
                        const representation: string = represent(value)
                        if (
                            representation &&
                            this.getAttribute(attributeName) !== representation
                        ) {
                            this.setAttribute(attributeName, representation)

                            break
                        }
                    }
                    if (this.hasAttribute(attributeName))
                        this.removeAttribute(attributeName)

                    break
                }
        }

        this.ignoreAttributeUpdateObservations = false
    }
    /**
     * Reflects wrapped component state back to web-component's attributes and
     * properties.
     * @param properties - Properties to update in reflected property state.
     */
    reflectProperties(properties: Partial<ExternalProperties>): void {
        this.reflectExternalProperties(properties)

        /*
            NOTE: Do not reflect properties which are hold in state. These
            values are only set once when they are explicitly set
            (see "setPropertyValue").
        */
        if (
            this.instance?.current?.state &&
            typeof this.instance.current.state === 'object'
        )
            for (const name of Object.keys(this.instance.current.state)
                .concat(
                    this.instance.current.state.modelState ?
                        Object.keys(this.instance.current.state.modelState) :
                        []
                )
            )
                if (Object.prototype.hasOwnProperty.call(
                    this.internalProperties, name
                ))
                    /*
                        We want to avoid fully deleting this property to know
                        which properties exist in the underlying instance.
                    */
                    this.setInternalPropertyValue(name, undefined)

        if (
            (this.internalProperties.model as {state?: unknown} | null)?.state
        ) {
            delete (this.internalProperties.model as {state: unknown}).state

            this.setInternalPropertyValue(
                'model', this.internalProperties.model
            )
        }

        for (const name of this.self.controllableProperties)
            if (Object.prototype.hasOwnProperty.call(properties, name))
                this.setInternalPropertyValue(name, properties[name])
    }
    /**
     * Reflect the given event handler call with the given parameter back to
     * current properties state.
     * @param name - Event name.
     * @param parameters - List of parameter to given event handler call.
     * @returns Mapped properties or null if nothing could be mapped.
     */
    async reflectEventToProperties(
        name: string, parameters: Array<unknown>
    ): Promise<Partial<ExternalProperties> | null> {
        /*
            NOTE: We enforce to update component state immediately after an
            event occurs since batching usually does not make sense here. An
            event runs within its own context.
            On the other hand, it can be necessary to immediately reflect a
            property change to the component internal state to avoid
            contradicting internal render cycles.
        */
        const oldBatchUpdatesConfiguration: boolean = this.batchUpdates
        this.batchUpdates = false

        let result: Partial<ExternalProperties> | null = null

        let handled = false
        // region check if there exists an explicit mapper
        if (
            this.self.eventToPropertyMapping &&
            Object.prototype.hasOwnProperty.call(
                this.self.eventToPropertyMapping, name
            ) &&
            isFunction(this.self.eventToPropertyMapping[name])
        ) {
            const wrappedMapping: (
                EventMapping<ExternalProperties, InternalProperties> |
                Promise<EventMapping<ExternalProperties, InternalProperties>>
            ) = (
                this.self.eventToPropertyMapping[name] as
                    EventMapper<ExternalProperties, InternalProperties>
            )(...parameters, this)

            const mapping: EventMapping<
                ExternalProperties, InternalProperties
            > = (
                wrappedMapping &&
                'then' in wrappedMapping &&
                isFunction((wrappedMapping as {then: unknown}).then)
            ) ?
                await wrappedMapping :
                wrappedMapping as
                    EventMapping<ExternalProperties, InternalProperties>

            handled = true
            if (Array.isArray(mapping)) {
                result = mapping[0]
                this.reflectProperties(result)
                extend(true, this.internalProperties, mapping[1])
            } else if (mapping === null)
                handled = false
            else if (typeof mapping === 'object') {
                result = mapping
                this.reflectProperties(mapping)
            }
        }
        // endregion
        if (!handled && parameters.length > 0 && isObject(parameters[0])) {
            /*
                Identified as somehow throw data back event (no synthetic
                event; derived from a user-triggered one) when following
                condition does not hold.
            */
            let newProperties: ExternalProperties =
                parameters[0] as ExternalProperties
            if (
                'persist' in parameters[0] &&
                isFunction((parameters[0] as {persist: () => void}).persist)
            ) {
                newProperties = {} as ExternalProperties
                for (const propertyName of Object.keys(this.self.propertyTypes))
                    for (const name of [propertyName].concat(
                        this.getPropertyAlias(propertyName) ?? []
                    )) {
                        const currentValue: unknown =
                            (
                                (parameters[0] as unknown as Event)
                                    .currentTarget &&
                                Object.prototype.hasOwnProperty.call(
                                    (parameters[0] as
                                        unknown as
                                        {currentTarget: Mapping<unknown>}
                                    ).currentTarget,
                                    name
                                )
                            ) ?
                                /*
                                    Update all known properties from event
                                    target instance.
                                */
                                (parameters[0] as
                                    unknown as
                                    {currentTarget: Mapping<unknown>}
                                ).currentTarget[name] :
                                /*
                                    Update all known properties from adapter
                                    instance.
                                */
                                this.getPropertyValue(name)

                        if (currentValue !== this.externalProperties[name])
                            (newProperties as Mapping<unknown>)[name] =
                                currentValue
                    }
            } else if (![null, undefined].includes(
                (newProperties.detail as {value: null} | null)?.value
            ))
                newProperties = {...newProperties.detail as ExternalProperties}

            result = newProperties
            this.reflectProperties(newProperties)
        }

        this.triggerRender('propertyReflected')

        this.batchUpdates = oldBatchUpdatesConfiguration

        return result
    }
    /**
     * Evaluates the given property value depending on its property definition
     * and registers in a property mapping object.
     * @param attributeName - Name of given value.
     * @param value - Value to evaluate.
     */
    evaluateStringOrNullAndSetAsProperty(
        attributeName: string, value: null | string
    ): void {
        const preEvaluate: boolean = attributeName.startsWith('-')
        const effectiveAttributeName: string = preEvaluate ?
            attributeName.substring(1) :
            attributeName

        let name: string = delimitedToCamelCase(effectiveAttributeName)
        const alias: null | string = this.getPropertyAlias(name)
        if (
            alias &&
            Object.prototype.hasOwnProperty.call(
                this.self.propertyTypes, alias
            )
        )
            name = alias

        if (Object.prototype.hasOwnProperty.call(
            this.self.propertyTypes, name
        )) {
            const type: PropertyConfiguration = this.self.propertyTypes[name]

            if (preEvaluate) {
                if (value) {
                    const result: EvaluationResult = evaluate(
                        value, {scope: {...UTILITY_SCOPE}, binding: this}
                    )

                    if (result.error) {
                        void log.warn(
                            `Failed to process pre-evaluation attribute`,
                            `"${attributeName}": ${result.error}. Will be`,
                            'set to "undefined".'
                        )

                        this.setInternalPropertyValue(name, undefined)
                    } else {
                        this.setInternalPropertyValue(name, result.result)
                        this.setExternalPropertyValue(name, result.result)
                    }
                }
            } else
                switch (type) {
                case boolean:
                case 'boolean': {
                    const booleanValue = ![null, 'false'].includes(value)
                    this.setInternalPropertyValue(name, booleanValue)
                    this.setExternalPropertyValue(name, booleanValue)

                    break
                }
                case func:
                case 'function': {
                    let error: null | string = null
                    let templateFunction: TemplateFunction | undefined

                    const scopeNames = [
                        'data',
                        'event',
                        'firstArgument',
                        'firstParameter',
                        'options'
                    ] as const

                    if (value) {
                        const result: CompilationResult = compile(
                            value,
                            {
                                scope: (scopeNames as unknown as Array<string>)
                                    .concat(
                                        'parameters',
                                        'scope',
                                        UTILITY_SCOPE_NAMES
                                    ),
                                execute: true,
                                binding: this
                            }
                        )
                        error = result.error
                        templateFunction = result.templateFunction

                        if (error)
                            void log.warn(
                                'Failed to compile given handler',
                                `"${attributeName}": ${error}.`
                            )
                    }

                    this.setInternalPropertyValue(
                        name,
                        (...parameters: Array<unknown>): unknown => {
                            if (this.outputEventNames.has(name))
                                void this.reflectEventToProperties(
                                    name, parameters
                                )

                            let result: unknown = undefined
                            if (!error) {
                                const scope = {
                                    parameters,
                                    ...UTILITY_SCOPE
                                } as
                                    unknown as
                                    CallbackScope
                                for (const name of scopeNames)
                                    scope[name] = parameters[0]

                                try {
                                    result = templateFunction?.(
                                        ...scopeNames
                                            .map((name) => scope[name]),
                                        parameters,
                                        scope,
                                        ...UTILITY_SCOPE_NAMES
                                            .map((name) => UTILITY_SCOPE[name])
                                    )
                                } catch (error) {
                                    void log.warn(
                                        'Failed to evaluate function',
                                        `"${attributeName}" with expression`,
                                        `"${value as string}" and scope`,
                                        'variables',
                                        `"${scopeNames.join('", "')}" set to`,
                                        `"${represent(parameters)}":`,
                                        `${error as string}. Set property`,
                                        `to "undefined".`
                                    )
                                }
                            }

                            if (!this.self.renderProperties.includes(name))
                                this.forwardEvent(name, parameters)

                            return result
                        }
                    )

                    if (!error)
                        this.setExternalPropertyValue(name, templateFunction)

                    break
                }
                case 'json': {
                    if (value) {
                        let evaluated: PlainObject
                        try {
                            evaluated = JSON.parse(value) as PlainObject
                        } catch (error) {
                            void log.warn(
                                'Error occurred during parsing given json',
                                `attribute "${attributeName}":`,
                                represent(error)
                            )

                            break
                        }
                        // NOTE: That both values do have to be avoided.
                        this.setInternalPropertyValue(name, evaluated)
                        this.setExternalPropertyValue(
                            name, copy(evaluated, false, 1)
                        )
                    } else {
                        this.setInternalPropertyValue(name, null)
                        this.setExternalPropertyValue(name, null)
                    }

                    break
                }
                case number:
                case 'number': {
                    if (value === null) {
                        this.setInternalPropertyValue(name, value)
                        this.setExternalPropertyValue(name, value)

                        break
                    }
                    /*
                        NOTE: You should not name this variable "number" since
                        babel gets confused caused by existing module wide
                        property type variable "number".
                    */
                    let numberValue: number | undefined = parseFloat(value)
                    if (isNaN(numberValue))
                        numberValue = undefined

                    this.setInternalPropertyValue(name, numberValue)
                    this.setExternalPropertyValue(name, numberValue)

                    break
                }
                case string:
                case 'string': {
                    this.setInternalPropertyValue(name, value)
                    this.setExternalPropertyValue(name, value)

                    break
                }
                case any:
                case array:
                case arrayOf:
                case element:
                case elementType:
                case instanceOf:
                case node:
                case object:
                case 'object':
                case objectOf:
                case oneOf:
                case oneOfType:
                case shape:
                case exact:
                case symbol:
                default: {
                    if (value) {
                        const evaluated: EvaluationResult =
                            evaluate(value, {binding: this})
                        if (evaluated.error) {
                            void log.warn(
                                'Error occurred during processing given',
                                `attribute configuration "${attributeName}":`,
                                evaluated.error
                            )

                            break
                        }
                        // NOTE: That both values do have to be avoided.
                        this.setInternalPropertyValue(name, evaluated.result)
                        this.setExternalPropertyValue(
                            name, copy(evaluated.result, false, 1)
                        )
                    } else if (this.hasAttribute(attributeName)) {
                        this.setInternalPropertyValue(name, true)
                        this.setExternalPropertyValue(name, true)
                    } else {
                        this.setInternalPropertyValue(name, null)
                        this.setExternalPropertyValue(name, null)
                    }

                    break
                }
                }
        }
    }
    /// endregion
    /// region render
    /**
     * Produces a promise resolving when all nested rendering promises have
     * been resolved. This only waits for registered nested components. That
     * means that nested components which where connected before the parent
     * component got initialized will not be waited for. That might happen
     * when nested component types got registered before the parent ones.
     */
    async waitForNestedComponentRendering(): Promise<void> {
        if (!this.childComponentInstances)
            return

        await Promise.all(this.childComponentInstances.map((component: Web) =>
            component.renderState.pending ?
                component.renderState.promise :
                Promise.resolve()
        ))
    }
    /**
     * Resolves the rendering promise.
     * @param reason - Rendering reason description.
     * @param resolveRendering - Indicates whether to resolve the rendering or
     * just return a resolving promise directly.
     * @returns A promise resolving when all nested render promises have been
     * resolved.
     */
    async resolveRenderingPromiseIfSet(
        reason: string, resolveRendering: boolean
    ): Promise<void> {
        if (resolveRendering) {
            await this.waitForNestedComponentRendering()

            this.renderState.pending = false
            this.renderState.resolve(reason)
            this.prepareNewRenderingPromise()
        }
    }
    /**
     * Sets up a new rendering cycle representing promise.
     */
    prepareNewRenderingPromise() {
        if (!this.renderState.pending)
            this.renderState.promise = new Promise<string>((resolve) => {
                this.renderState.resolve = (reason: string) => {
                    this.renderState.pending = false
                    resolve(reason)
                }
            })
    }
    /**
     * Triggers a new rendering cycle by respecting batch configuration.
     * @param reason - A description why rendering should be triggered.
     */
    triggerRender(reason: string) {
        if (this.batchUpdates) {
            if (!this.batchedUpdateRunning) {
                this.batchedUpdateRunning = true
                void timeout(() => {
                    this.batchedUpdateRunning = false

                    void this.render(reason)
                })
            }
        } else
            void this.render(reason)
    }
    /**
     * Creates shadow root if not created yet and assigns to the current root
     * property.
     */
    applyShadowRootIfNotExisting() {
        if (this.self.shadowDOM && this.hostDomNode === this)
            this.hostDomNode = (
                (!('attachShadow' in this) && 'ShadyDOM' in window) ?
                    (
                        window as unknown as
                            {ShadyDOM: {wrap: (domNode: HTMLElement) =>
                                HTMLElement
                            }}
                    ).ShadyDOM.wrap(this) :
                    this
            ).attachShadow(
                isObject(this.self.shadowDOM) ?
                    this.self.shadowDOM :
                    {mode: 'open'}
            )
    }
    /**
     * Determines a new scope object with a useful default set of environment
     * values.
     * @param scope - To apply to generated scope.
     */
    determineRenderScope(scope: Mapping<unknown> = {}) {
        this.scope = {
            ...(this.parentInstance?.scope || {}),
            ...this.scope,
            ...this.internalProperties,
            parentInstance: this.parentInstance,
            rootInstance: this.rootInstance,
            self: this,
            [lowerCase(this.self._name) || 'instance']: this,
            ...scope
        }
        this.scope.scope = this.scope
    }
    /**
     * Does the rendering job. Should be called when ever state changes should
     * be projected to the hosts dom content.
     * @param reason - Description why rendering is necessary.
     * @param resolveRendering - Indicates whether rendering should be resolved
     * finally. Should be set to "false" via super calls in inherited render
     * methods which do further dom manipulations afterward and resolve the
     * rendering process by their own.
     * @returns A promise resolving when rendering has been finished. A promise
     * may be needed for classes inheriting from this class.
     */
    async render(reason = 'unknown', resolveRendering = true): Promise<void> {
        this.unRender('reRender', reason)

        this.childComponentInstances = []
        this.renderState.pending = true

        if (this.isRoot) {
            await this.resolveRenderingPromiseIfSet(reason, resolveRendering)

            if (resolveRendering) {
                await Promise.all(this.self.pendingRenderPromises)
                this.self.pendingRenderPromises = []
            }
        }

        this.self.pendingRenderPromises.push(this.renderState.promise)

        this.determineRenderScope()

        /*
            NOTE: "unRender" has removed all registered event listeners
            including root ones so we have to bind them again (with the newly
            determined scope) before dispatching the "render" event.
        */
        if (this.self.applyRootBinding && this.isRoot)
            this.applyBinding(this, this.scope)

        if (!(
            this.self.doRender &&
            this.dispatchEvent(new CustomEvent(
                'render', {detail: {reason, scope: this.scope}}
            ))
        )) {
            await this.resolveRenderingPromiseIfSet(reason, resolveRendering)

            return
        }

        const evaluated: EvaluationResult = evaluate(
            `\`${this.self.content as string}\``, {scope: this.scope}
        )
        if (evaluated.error) {
            void log.warn(`Failed to process template: ${evaluated.error}`)

            this.renderState.resolve(reason)
            await Promise.all(this.self.pendingRenderPromises)

            return
        }

        this.applyShadowRootIfNotExisting()

        /*
            NOTE: We first render into an intermediate render target and apply
            slot content until we finally publish everything to the document.
            This avoids painting twice and internetexplorer bugs with an empty
            node after first overwriting the content of "this.rootInstance".
        */
        const renderTargetDomNode: HTMLDivElement =
            document.createElement('div')
        renderTargetDomNode.innerHTML =
            (evaluated as PositiveEvaluationResult).result

        this.applySlots(
            renderTargetDomNode, {...this.scope, parentInstance: this}
        )

        this.hostDomNode.innerHTML = renderTargetDomNode.innerHTML

        /*
            NOTE: Event handler have to be bound before nested components
            dispatch their first events (like "render"). Nested components
            render in a later event queue so binding them synchronously here
            is early enough.
        */
        this.applyBindings(
            this.hostDomNode.firstChild,
            this.scope,
            this.self.renderSlots,
            true,
            false
        )

        /*
            NOTE: Wait until nested components have registered themselves to be
            able to wait for their rendering.
        */
        await timeout()

        void this.waitForNestedComponentRendering().then(() => {
            this.applyBindings(
                this.hostDomNode.firstChild,
                this.scope,
                this.self.renderSlots,
                false,
                true
            )
        })

        await this.resolveRenderingPromiseIfSet(reason, resolveRendering)
    }
    /**
     * Should free up memory listeners related to deprecated HTML.
     * @param _reason - Description why rendering is necessary.
     * @param _reRenderReason - Description why a re-rendering is necessary.
     */
    unRender(_reason = 'unknown', _reRenderReason?: string) {
        this.unregisterDomNodeEventBindings()
    }
    /// endregion
    // endregion
}
export const api: WebComponentAPI<
    HTMLElement, Mapping<unknown>, Mapping<unknown>, typeof Web
> = {
    component: Web,
    register: (tagName: string = determineTagName(Web._name)) => {
        customElements.define(tagName, Web)
    }
}
export default Web
